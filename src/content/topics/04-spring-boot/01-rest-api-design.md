---
slug: rest-api-design
title: REST API Design & Error Handling
level: Advanced
readTime: 12
tags: REST, ProblemDetail, validation, versioning, idempotency, pagination
summary: Designing APIs that survive years of change — resource modelling, status codes, RFC 9457 errors, validation, versioning, pagination, idempotency keys and HTTP clients.
---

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
