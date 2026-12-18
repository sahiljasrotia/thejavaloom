---
slug: rest-api-design
title: REST API Design & Error Handling
level: Advanced
readTime: 16
tags: REST, ProblemDetail, validation, versioning, idempotency, pagination
summary: Designing APIs that survive years of change — resource modelling, status codes, RFC 9457 errors, validation, versioning, pagination, idempotency keys and HTTP clients.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "REST API design in 2 minutes",
 "cards": [
  {
   "emoji": "🧭",
   "title": "Nouns, not verbs",
   "text": "`POST /orders`, `GET /orders/42`, `POST /orders/42/cancel` for actions. Status codes carry meaning: 201 created, 404 missing, 409 conflict, 422 invalid.",
   "tone": "info"
  },
  {
   "emoji": "🧾",
   "title": "One error format",
   "text": "Use **RFC 9457 ProblemDetail** (built into Spring 6): `type`, `title`, `status`, `detail`, plus your own fields. Clients parse every error the same way.",
   "punch": "Every error looks the same.",
   "tone": "ok"
  },
  {
   "emoji": "🛂",
   "title": "DTOs, not entities",
   "text": "Never return JPA entities: you leak internals, trigger lazy-loading errors and lock your DB schema to your API. Map to request and response records.",
   "tone": "warn"
  },
  {
   "emoji": "📄",
   "title": "Paginate everything",
   "text": "Offset pages are simple but slow deep down and shift when data changes. **Cursor (keyset)** pagination is stable and fast for feeds.",
   "tone": "info"
  },
  {
   "emoji": "🔁",
   "title": "Idempotency keys",
   "text": "The client sends `Idempotency-Key: abc` with a POST. A retry with the same key returns the **first** result instead of charging twice.",
   "punch": "Retries must never double-charge.",
   "tone": "ok"
  },
  {
   "emoji": "🧬",
   "title": "Evolve without breaking",
   "text": "Adding fields is safe; removing or renaming breaks clients. Version (`/v2` or a header) only for real breaking changes.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "A mobile client times out on POST /payments and retries. How do you avoid a double charge?",
  "options": [
   "Tell clients never to retry",
   "Use PUT instead of POST",
   "Idempotency-Key header: store the result per key and replay it on retry",
   "Return 500 on the retry"
  ],
  "answer": 2,
  "why": "The server remembers the key and the first response, so a retry gets the same answer without a second charge."
 }
}
```

## Start here: the mental model

**In one sentence:** a good REST API is a contract — predictable URLs, honest HTTP status codes, a consistent error format and safe retries — that clients can rely on for years while the code behind it changes.

**An analogy: a well-run post office.**

- **Resources are addresses** (`/customers/42/orders`); **HTTP methods are what you do there**: look (GET), deliver a new parcel (POST), replace (PUT), adjust (PATCH), remove (DELETE).
- **Status codes are the receipt**: 201 "parcel accepted, here's its tracking number (Location header)", 404 "no such address", 409 "conflict — someone changed it first", 429 "too many parcels, come back later".
- **Idempotency keys are tracking numbers on the sender's side**: if you're not sure your parcel arrived, you can resend with the same number and the post office won't deliver it twice.

**Why it matters for seniors.** Once an API has consumers you can't change it freely. Interviewers look for: consistent errors (RFC 9457 `ProblemDetail`), validation at the edge, versioning and deprecation, pagination that scales, safe retries for payments, and timeouts on every outbound call.

**How to design an endpoint, in five questions:**

1. What is the resource and its URL?
2. Which method, and is it idempotent?
3. What does success return (status, body, headers)?
4. What does each failure return — in the same error shape as every other endpoint?
5. What happens if the client retries, or the list has a million rows?

## Key terms

| Term | Plain meaning |
|---|---|
| Resource | A thing the API exposes (order, customer), addressed by a URL |
| Idempotent | Doing it twice has the same effect as once (GET, PUT, DELETE) |
| Safe method | Doesn't change server state (GET, HEAD) |
| DTO | Data Transfer Object — the request/response shape, separate from entities |
| `ProblemDetail` (RFC 9457) | Standard JSON error format: type, title, status, detail |
| Bean Validation | Annotations like `@NotBlank`, `@Positive` checked with `@Valid` |
| Idempotency key | Client-generated id that lets the server safely ignore duplicate requests |
| Offset pagination | `?page=3&size=50` — simple, slow for deep pages |
| Keyset / cursor pagination | "Give me 50 after this id" — fast and stable |
| ETag / `If-Match` | Version tag used for caching and optimistic concurrency |
| Contract test | Test that checks provider and consumer agree on the API |

## Request flow in Spring MVC

```diagram
{
 "type": "flow",
 "title": "A request through Spring MVC",
 "nodes": [
  {
   "id": "filters",
   "label": "Servlet filters",
   "sub": "security, CORS, tracing",
   "detail": "Run before Spring MVC. Spring Security's filter chain lives here."
  },
  {
   "id": "ds",
   "label": "DispatcherServlet",
   "detail": "The front controller."
  },
  {
   "id": "map",
   "label": "HandlerMapping",
   "sub": "find the @RequestMapping",
   "detail": "No match → 404 (`NoResourceFoundException` in Spring 6.1+)."
  },
  {
   "id": "pre",
   "label": "HandlerInterceptor.preHandle",
   "detail": "Cross-cutting checks with access to the handler method."
  },
  {
   "id": "args",
   "label": "HandlerAdapter + argument resolvers",
   "sub": "@RequestBody via Jackson, @Valid",
   "detail": "Converts JSON with an `HttpMessageConverter`, then runs Bean Validation."
  },
  {
   "id": "ctrl",
   "label": "Controller → service",
   "detail": "Your code."
  },
  {
   "id": "ret",
   "label": "Return value → HttpMessageConverter",
   "detail": "Serialises the DTO (never the entity) to JSON."
  },
  {
   "id": "ok",
   "label": "200 / 201 + JSON",
   "kind": "ok",
   "detail": "Interceptors' postHandle/afterCompletion run."
  },
  {
   "id": "ex",
   "label": "HandlerExceptionResolver",
   "sub": "@RestControllerAdvice",
   "kind": "warn",
   "detail": "Your global advice maps exceptions to RFC 9457 `ProblemDetail`."
  },
  {
   "id": "e400",
   "label": "400 ProblemDetail + field errors",
   "kind": "bad",
   "detail": "From `MethodArgumentNotValidException`."
  },
  {
   "id": "e404",
   "label": "404 ProblemDetail",
   "kind": "bad",
   "detail": "From your domain `OrderNotFoundException`, with a stable `type` URI and the trace id."
  }
 ],
 "variants": [
  {
   "label": "happy path",
   "path": [
    "filters",
    "ds",
    "map",
    "pre",
    "args",
    "ctrl",
    "ret",
    "ok"
   ],
   "tone": "ok",
   "note": "Request DTO in, response DTO out."
  },
  {
   "label": "invalid body",
   "path": [
    "filters",
    "ds",
    "map",
    "pre",
    "args",
    "ex",
    "e400"
   ],
   "answers": {
    "args": "@Valid failed"
   },
   "tone": "bad",
   "note": "The controller method never runs; one global handler shapes every validation error the same way."
  },
  {
   "label": "domain exception",
   "path": [
    "filters",
    "ds",
    "map",
    "pre",
    "args",
    "ctrl",
    "ex",
    "e404"
   ],
   "answers": {
    "ctrl": "throws OrderNotFound"
   },
   "tone": "bad",
   "note": "Translate domain exceptions at the edge; never leak stack traces or SQL."
  }
 ]
}
```

## Resource design essentials

| Concern | Guideline |
|---|---|
| URIs | Nouns, plural, hierarchical: `/customers/{id}/orders` |
| Methods | GET safe+idempotent; PUT/DELETE idempotent; POST not; PATCH for partial |
| Create | `201 Created` + `Location` header |
| Async work | `202 Accepted` + status resource |
| Validation error | `400` (malformed) / `422` (semantically invalid) — pick one convention |
| Conflicts | `409` (version conflict, duplicate) ; `412` with `If-Match` ETags |
| Rate limited | `429` + `Retry-After` |
| Never | 200 with `{"error": …}` body |

## Errors: RFC 9457 ProblemDetail (Spring 6+)

```java
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(OrderNotFoundException.class)
    ProblemDetail notFound(OrderNotFoundException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        pd.setType(URI.create("https://api.acme.com/problems/order-not-found"));
        pd.setProperty("orderId", ex.orderId());
        return pd;
    }

    @Override   // field-level validation errors
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
            HttpHeaders h, HttpStatusCode s, WebRequest r) {
        ProblemDetail pd = ex.getBody();
        pd.setProperty("errors", ex.getFieldErrors().stream()
            .map(fe -> Map.of("field", fe.getField(), "message", fe.getDefaultMessage())).toList());
        return ResponseEntity.badRequest().body(pd);
    }
}
```

Enable for built-in exceptions with `spring.mvc.problemdetails.enabled=true`. Never leak stack traces or SQL in responses; include a **trace id** for support.

## Validation

`@Valid @RequestBody CreateOrder cmd` with Jakarta Bean Validation (`@NotBlank`, `@Positive`, custom `@ConstraintValidator`). Use **validation groups** for create vs update; `@Validated` on the class for method-level validation of `@PathVariable`/`@RequestParam`. Keep business rules (e.g. "credit limit") in the domain, not in annotations.

## DTOs, not entities

Expose request/response **records**; map with MapStruct or hand-written mappers. Returning entities leaks schema, triggers lazy-loading during serialization, and couples API to DB.

## Versioning

| Strategy | Example | Trade-off |
|---|---|---|
| URI | `/v2/orders` | Visible, cache-friendly; most common |
| Header / media type | `Accept: application/vnd.acme.v2+json` | Purer REST; harder to test/cURL |
| Spring Framework 7 | `@GetMapping(version = "2")` + `ApiVersionConfigurer` | Built-in first-class versioning |

Prefer **additive, backward-compatible** changes (tolerant reader); version only on breaking changes; publish deprecation (`Deprecation`/`Sunset` headers) and measure usage before removal. Contract tests (Spring Cloud Contract / Pact) catch breaks.

## Pagination

- **Offset** (`?page=3&size=50`) – simple, but `OFFSET 100000` scans and skips; inconsistent with concurrent inserts.
- **Keyset / cursor** (`?after=2024-05-01T10:00Z_9812`) – `WHERE (created_at, id) > (?, ?) ORDER BY created_at, id LIMIT 50` uses an index; stable. Spring Data's `ScrollPosition` / `Window` supports it.

## Idempotency for POST

Clients send `Idempotency-Key: <uuid>`. Server stores key → (request hash, status, response) with a TTL in a table with a **unique constraint** (or Redis `SET NX`). Repeated key returns the stored response; different payload with same key → `422`. Essential for payments and any client that retries on timeout.

## HTTP clients (outbound)

- `RestClient` (6.1+) – fluent, synchronous; pairs perfectly with virtual threads.
- `WebClient` – reactive/non-blocking.
- **HTTP interface clients** – `@HttpExchange` declarative interfaces backed by either.
- `RestTemplate` – maintenance mode.
Always configure **connect and read timeouts**, connection pool limits, and resilience (retry with back-off only for idempotent calls).

## Worked example: designing a payment endpoint

**Requirement.** Mobile clients create payments; networks are flaky and clients retry.

**Step 1 — the request and the happy path.**

```http
POST /v1/payments
Idempotency-Key: 9f1c2b7e-…
Content-Type: application/json

{ "orderId": "o-1001", "amount": "49.99", "currency": "EUR" }
```

```http
HTTP/1.1 201 Created
Location: /v1/payments/p-77
{ "id": "p-77", "status": "CAPTURED" }
```

**Step 2 — validation and errors in one shape.**

```java
public record CreatePayment(@NotBlank String orderId,
                            @Positive BigDecimal amount,
                            @NotNull Currency currency) {}

@PostMapping("/v1/payments")
ResponseEntity<PaymentView> create(@RequestHeader("Idempotency-Key") String key,
                                   @Valid @RequestBody CreatePayment cmd) { … }
```

Invalid input never reaches the controller body; the global `@RestControllerAdvice` returns:

```json
{ "type": "https://api.acme.com/problems/validation", "title": "Invalid request",
  "status": 400, "errors": [{ "field": "amount", "message": "must be greater than 0" }],
  "traceId": "4bf92f35…" }
```

**Step 3 — make retries safe.** A table `idempotency_keys(key PRIMARY KEY, request_hash, status, response)`:

- New key → insert `IN_PROGRESS`, charge the card, store the response, mark `COMPLETED`.
- Same key, completed → return the stored response (no second charge).
- Same key, still in progress → `409 Conflict`.
- Same key, different body → `422 Unprocessable Entity`.

**Step 4 — evolve without breaking.** New optional fields are fine; a breaking change becomes `/v2`, with `Deprecation`/`Sunset` headers on `/v1` and usage metrics before removal.

**How to tell it in an interview.** "Validation at the edge, one ProblemDetail format, idempotency keys backed by a unique constraint so retries never double-charge, and additive changes with a deprecation process for breaking ones."

## Cheat sheet

- **Nouns in URLs, verbs are HTTP methods;** POST creates → `201 + Location`.
- **Status codes mean something:** 400/422 invalid, 401 not authenticated, 403 not allowed, 404 missing, 409 conflict, 429 rate limited.
- **One global error handler** returning `ProblemDetail` with a trace id; never leak stack traces or SQL.
- **DTOs (records), not entities,** in requests and responses.
- **Validate with `@Valid`** at the edge; business rules live in the domain.
- **Idempotency keys** for any POST a client may retry.
- **Keyset pagination** for large or changing lists.
- **Version only for breaking changes;** deprecate with headers and measure usage before removal.
- **Every outbound client gets connect + read timeouts.**

<!-- signals -->
- Uses ProblemDetail and a single global handler; consistent, documented error contract.
- Designs for evolution: additive changes, deprecation process, contract tests.
- Knows keyset pagination and idempotency keys and when they matter.
- Configures timeouts on every outbound client.

<!-- pitfalls -->
- Exposing JPA entities directly (lazy-loading exceptions, infinite recursion, schema leakage).
- Retrying non-idempotent POSTs blindly.
- Using offset pagination for deep pages on large tables.
- Default no-timeout HTTP clients.

<!-- questions -->
### Q: How do you design a global error-handling strategy for a set of microservices?
A shared library/starter that provides a `@RestControllerAdvice` mapping domain exception types to ProblemDetail (RFC 9457) with stable `type` URIs, a human `title`/`detail`, machine-readable extension fields (error code, field errors), and the trace id. Validation errors standardized; unknown exceptions → 500 with generic message (logged once with stack trace). Clients use the same model to decode errors. Document error types in OpenAPI.

### Q: [Expert] How would you implement idempotent payment creation?
Require an `Idempotency-Key` header. In one transaction: insert into `idempotency_keys(key, request_hash, status='IN_PROGRESS')` (unique constraint makes concurrent duplicates fail fast → return 409 or wait), perform the business operation, then store the response and mark `COMPLETED`. On repeats with the same key and hash, return the saved response; with a different hash, return 422. Use a TTL cleanup job. Downstream payment-provider calls also get an idempotency key derived from ours. For crash between provider call and DB update, a reconciliation job queries the provider by our key.

### Q: Offset vs keyset pagination?
Offset is simple and supports random page jumps but gets slower with depth (DB must read and discard `OFFSET` rows) and shows duplicates/skips when data changes between requests. Keyset uses the last seen sort key(s) as a cursor with an indexed range predicate, giving constant-time pages and stable results, but no random access and requires a deterministic, unique sort order (add the id as a tie-breaker).

### Q: How do you version APIs and retire old versions?
Avoid breaking changes: add fields, never repurpose; clients ignore unknown fields. When a break is unavoidable, introduce `v2` (URI or media type) while keeping `v1`, mark `v1` with `Deprecation`/`Sunset` headers, track usage per client (metrics by API key), communicate timelines, and remove only when traffic is zero. Consumer-driven contract tests in CI prevent accidental breaks.

### Q: [Core] PUT vs PATCH?
PUT replaces the whole resource representation at a known URI and is idempotent. PATCH applies a partial modification (JSON Merge Patch or JSON Patch); it's not guaranteed idempotent (e.g. "append"). Use PATCH for partial updates, ideally with optimistic concurrency via ETag/`If-Match`.
