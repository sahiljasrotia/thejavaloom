---
slug: spring-security
title: Spring Security, OAuth2 & JWT
level: Advanced
readTime: 18
tags: Security, filter chain, OAuth2, JWT, resource server, method security
summary: The filter chain architecture, authentication flow, stateless JWT resource servers, OAuth2/OIDC flows, method security and secure-by-default configuration in Spring Security 6.
---

## ⚡ 2-minute version

One idea per card: tap, swipe or press **Next**. One quick question at the end.

```diagram
{
 "type": "bites",
 "title": "Spring Security in 2 minutes",
 "cards": [
  {
   "emoji": "🚪",
   "title": "A chain of filters",
   "text": "Every request passes through the **SecurityFilterChain**: read credentials → authenticate → store in `SecurityContext` → authorise.",
   "tone": "info"
  },
  {
   "emoji": "🧩",
   "title": "Config is just beans",
   "text": "Spring Security 6: define a `SecurityFilterChain` bean with the lambda DSL. `WebSecurityConfigurerAdapter` is gone.",
   "tone": "info"
  },
  {
   "emoji": "🎫",
   "title": "JWT resource server",
   "text": "The API checks the token's **signature, issuer, audience and expiry** using the auth server's public keys (JWKS). No session needed.",
   "punch": "Verify signature, issuer, audience and expiry. Every time.",
   "tone": "ok"
  },
  {
   "emoji": "🔑",
   "title": "OAuth2 flows",
   "text": "Users: **Authorization Code + PKCE**. Service to service: **Client Credentials**. Implicit and password grants are obsolete.",
   "tone": "ok"
  },
  {
   "emoji": "🛡️",
   "title": "Method security",
   "text": "`@PreAuthorize(\"hasRole('ADMIN') or #id == authentication.name\")` close to the business logic, not just URL rules.",
   "tone": "info"
  },
  {
   "emoji": "🍪",
   "title": "CSRF and CORS",
   "text": "CSRF protects **cookie** sessions; disable it only for stateless token APIs. CORS is the browser asking permission: never `*` with credentials.",
   "tone": "warn"
  }
 ],
 "quiz": {
  "q": "Which OAuth2 flow should a backend service use to call another backend service?",
  "options": [
   "Client Credentials",
   "Implicit",
   "Authorization Code + PKCE",
   "Resource Owner Password"
  ],
  "answer": 0,
  "why": "No user is involved: the service authenticates as itself with its client ID and secret (or a private key) and gets a token."
 }
}
```

## Start here: the mental model

**In one sentence:** Spring Security is a chain of servlet filters in front of your controllers that first works out *who* is calling (authentication) and then decides *whether they're allowed* (authorization) — URL by URL, and method by method.

**An analogy: airport security.**

- **Check-in (authentication):** you show your passport or boarding pass (password, JWT). If it's fake or expired, you're stopped with **401 Unauthorized** — "we don't know who you are".
- **Gate (authorization):** your boarding pass is real but it's for another flight or not business class — **403 Forbidden** — "we know who you are, but you can't go here".
- **The filter chain** is the line of checkpoints, in order. Different terminals can have different checkpoint lines (multiple `SecurityFilterChain`s: one for `/api/**` with tokens, one for the website with login pages and cookies).
- **Object-level checks** are the flight attendant checking your seat number: even with a valid boarding pass, you can't sit in someone else's seat (you can't read someone else's order).

**Why seniors get asked about it.** Security bugs are expensive. Interviewers check you can explain the flow of a request, choose the right OAuth2 flow, validate JWTs properly (issuer, audience, expiry), handle token revocation, and prevent users from accessing other users' data.

## Key terms

| Term | Plain meaning |
|---|---|
| Authentication | Proving who the caller is |
| Authorization | Deciding what the caller may do |
| Principal / authorities | The authenticated identity / its permissions (roles, scopes) |
| `SecurityContext` | Holds the current `Authentication`, usually per thread |
| Filter chain | Ordered servlet filters that process every request |
| JWT | Signed token containing claims (subject, expiry, issuer, audience, scopes) |
| Resource server | An API that accepts and validates access tokens |
| OAuth2 / OIDC | Standards for delegated access / login on top of OAuth2 |
| Authorization Code + PKCE | The secure OAuth2 flow for apps with users |
| Client Credentials | OAuth2 flow for service-to-service calls (no user) |
| CSRF | Attack that abuses a logged-in browser's cookies |
| IDOR | Insecure Direct Object Reference: accessing another user's data by changing an id |

## Architecture

```diagram
{
 "type": "flow",
 "title": "Which SecurityFilterChain handles a request?",
 "nodes": [
  {
   "id": "container",
   "label": "Servlet container",
   "detail": "Tomcat runs the registered servlet filters."
  },
  {
   "id": "dfp",
   "label": "DelegatingFilterProxy",
   "sub": "\"springSecurityFilterChain\"",
   "detail": "A plain servlet filter that delegates to a Spring bean — bridges the servlet world and the ApplicationContext."
  },
  {
   "id": "fcp",
   "label": "FilterChainProxy",
   "sub": "first matching chain wins",
   "detail": "Holds an ordered list of `SecurityFilterChain` beans and picks the first whose `securityMatcher` matches. Order them with `@Order`."
  },
  {
   "id": "c1",
   "label": "Chain #1 securityMatcher(\"/api/**\")?",
   "kind": "decision",
   "detail": "Stateless API chain."
  },
  {
   "id": "api",
   "label": "Cors → BearerToken → Authorization → ExceptionTranslation",
   "kind": "ok",
   "detail": "JWT resource server, STATELESS sessions, CSRF disabled (no cookies)."
  },
  {
   "id": "c2",
   "label": "Chain #2 (catch-all /**)?",
   "kind": "decision",
   "detail": "Browser chain, ordered last."
  },
  {
   "id": "web",
   "label": "Csrf → Session → OAuth2Login/FormLogin → Authorization",
   "kind": "ok",
   "detail": "Cookie sessions, so CSRF protection must stay on."
  }
 ],
 "variants": [
  {
   "label": "GET /api/orders",
   "path": [
    "container",
    "dfp",
    "fcp",
    "c1",
    "api"
   ],
   "answers": {
    "c1": "match"
   },
   "tone": "ok",
   "note": "Only the API chain's filters run; the browser chain is never consulted."
  },
  {
   "label": "GET /login",
   "path": [
    "container",
    "dfp",
    "fcp",
    "c1",
    "c2",
    "web"
   ],
   "answers": {
    "c1": "no match",
    "c2": "match"
   },
   "tone": "ok",
   "note": "Two chains let you mix a stateless API and a session-based UI in one app without compromising either."
  }
 ]
}
```

Authentication flow: a filter extracts credentials → `AuthenticationManager` (`ProviderManager`) → `AuthenticationProvider` (`DaoAuthenticationProvider` + `UserDetailsService` + `PasswordEncoder`, or `JwtAuthenticationProvider`) → authenticated `Authentication` stored in `SecurityContextHolder` (ThreadLocal by default).

## Security 6 configuration (component-based)

```java
@Configuration @EnableWebSecurity @EnableMethodSecurity
class SecurityConfig {
    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
            .securityMatcher("/api/**")
            .csrf(csrf -> csrf.disable())                       // stateless bearer-token API only!
            .sessionManagement(s -> s.sessionCreationPolicy(STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.GET, "/api/products/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .anyRequest().authenticated())
            .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(rolesFromClaims())))
            .build();
    }
}
```

`WebSecurityConfigurerAdapter` was removed in 6.0 — expose `SecurityFilterChain` beans. `antMatchers` → `requestMatchers`.

## JWT resource server

```yaml
spring.security.oauth2.resourceserver.jwt.issuer-uri: https://auth.acme.com/realms/main
```

Spring fetches the JWKS, validates **signature, `exp`/`nbf`, `iss`** (add `aud` validation yourself!), and maps `scope`/`scp` claims to `SCOPE_x` authorities. Customize with a `JwtAuthenticationConverter` to map roles.

### JWT trade-offs (be ready to discuss)
- ✅ Stateless verification, no session store, works across services.
- ❌ **Can't revoke** before expiry → short-lived access tokens (5–15 min) + refresh tokens (rotated, revocable), or token introspection for high-risk APIs.
- ❌ Size in every request; data in claims becomes stale.
- Never put secrets/PII in a JWT (it's only signed, not encrypted). Reject `alg: none`; pin algorithms.

## OAuth2 / OIDC flows

| Flow | Who | Notes |
|---|---|---|
| **Authorization Code + PKCE** | Browser SPA, mobile, web apps | The default for users; PKCE mandatory in OAuth 2.1 |
| **Client Credentials** | Service-to-service | No user; scopes per client |
| Token Exchange (RFC 8693) | Service acting on behalf of user | Downscoped tokens across hops |
| ~~Implicit~~, ~~Password~~ | — | Deprecated |

For browser apps, the **BFF pattern** (Spring Cloud Gateway / `oauth2Login` keeps tokens server-side, browser gets an HttpOnly session cookie) avoids storing tokens in `localStorage` (XSS-exposed).

Spring Authorization Server provides a self-hosted OAuth2/OIDC provider; most enterprises use Keycloak, Okta, Entra ID, Cognito.

## Method security

```java
@PreAuthorize("hasAuthority('SCOPE_orders:write') and @orderGuard.isOwner(#orderId, authentication)")
public void cancel(Long orderId) { ... }

@PostAuthorize("returnObject.ownerId() == authentication.name")
public OrderView get(Long id) { ... }
```

Proxy-based (same self-invocation caveat). Prevents **IDOR** / broken object-level authorization — the #1 API security risk (OWASP API Top 10).

## CSRF, CORS & headers

- CSRF protection is required for **cookie-based** sessions; can be disabled for pure bearer-token APIs.
- CORS: configure a `CorsConfigurationSource` bean; never `allowedOrigins("*")` with credentials.
- Defaults add HSTS, `X-Content-Type-Options`, frame options; add a CSP for UIs.

## Passwords & secrets

`DelegatingPasswordEncoder` (`{bcrypt}` / `{argon2}` prefixes) allows hash upgrades. Secrets from Vault / cloud secret managers, rotated; never in git. mTLS or signed tokens between services (or a service mesh).

## Worked example: securing an orders API with JWTs

**Requirement.** `/api/**` is called by a SPA and by other services with OAuth2 access tokens from Keycloak. Customers may only see their own orders; admins can see all.

**Step 1 — the filter chain.**

```java
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http.securityMatcher("/api/**")
        .csrf(c -> c.disable())                                   // bearer tokens, no cookies
        .sessionManagement(s -> s.sessionCreationPolicy(STATELESS))
        .authorizeHttpRequests(a -> a
            .requestMatchers(HttpMethod.GET, "/api/products/**").permitAll()
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .anyRequest().authenticated())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .build();
}
```

**Step 2 — validate the audience.** By default Spring checks signature, expiry and issuer, but not that the token was meant for *this* API. A token issued for `billing-api` would be accepted. Add an audience validator:

```java
@Bean JwtDecoder jwtDecoder(OAuth2ResourceServerProperties props) {
    NimbusJwtDecoder d = NimbusJwtDecoder.withIssuerLocation(props.getJwt().getIssuerUri()).build();
    d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
        JwtValidators.createDefaultWithIssuer(props.getJwt().getIssuerUri()),
        new JwtClaimValidator<List<String>>("aud", aud -> aud != null && aud.contains("orders-api"))));
    return d;
}
```

**Step 3 — check ownership, not just login.** `authenticated()` lets any customer call `GET /api/orders/42`. Add an object-level check:

```java
@PreAuthorize("hasRole('ADMIN') or @orderGuard.isOwner(#id, authentication)")
@GetMapping("/api/orders/{id}")
OrderView get(@PathVariable long id) { … }
```

…and write a test where customer A requests customer B's order and expects `403`.

**How to tell it in an interview.** "Stateless chain for `/api/**`, JWT validation including audience, role rules at the URL level, and ownership checks with method security, because URL rules alone leave IDOR holes."

## Cheat sheet

- **401 = not authenticated, 403 = authenticated but not allowed.**
- **Expose `SecurityFilterChain` beans** (Security 6); several chains with `securityMatcher`, first match wins.
- **CSRF protection is required with cookie sessions;** it can be off for pure bearer-token APIs.
- **Validate JWT signature, `exp`, `iss` and `aud`;** pin algorithms; keep access tokens short-lived.
- **Revocation:** short access tokens + rotating refresh tokens; introspection or deny-lists for high-risk APIs.
- **Flows:** Authorization Code + PKCE for users, Client Credentials for services, Token Exchange for on-behalf-of.
- **SPAs:** prefer a BFF with HttpOnly cookies over tokens in `localStorage`.
- **Always check object ownership** (`@PreAuthorize` with a guard bean, or filter by owner in the query).

<!-- signals -->
- Can explain the filter chain, multiple chains with `securityMatcher`, and where authentication vs authorization happens.
- Knows JWT validation specifics (issuer, audience, algorithm) and revocation strategies.
- Picks correct OAuth flows (Auth Code + PKCE, Client Credentials, Token Exchange) and the BFF pattern for SPAs.
- Implements object-level authorization, not just role checks.

<!-- pitfalls -->
- Disabling CSRF on a cookie-session app because "it broke POSTs".
- Long-lived JWTs without revocation; storing tokens in `localStorage`.
- Not validating `aud` → tokens for another API accepted.
- Only checking roles at the URL level, leaving IDOR holes.
- Losing `SecurityContext` in `@Async` threads (use `DelegatingSecurityContextExecutor` or `MODE_INHERITABLETHREADLOCAL` carefully).

<!-- questions -->
### Q: Walk through what happens when a request with a Bearer token hits a Spring Boot resource server.
`FilterChainProxy` selects the matching `SecurityFilterChain`. `BearerTokenAuthenticationFilter` extracts the token and calls the `AuthenticationManager`; `JwtAuthenticationProvider` uses `JwtDecoder` (Nimbus) to verify the signature using cached JWKS keys from the issuer, validate timestamps and issuer (plus any custom validators like audience), then `JwtAuthenticationConverter` maps claims to authorities. The resulting `JwtAuthenticationToken` goes into the `SecurityContextHolder`. `AuthorizationFilter` evaluates `authorizeHttpRequests` rules; failures go through `ExceptionTranslationFilter` → 401 (`AuthenticationEntryPoint`) or 403 (`AccessDeniedHandler`). Method security may apply further checks.

### Q: [Expert] How do you handle token revocation with JWTs?
Short access-token lifetimes limit exposure; refresh tokens are stored server-side by the authorization server, rotated on use (reuse detection revokes the family) and revocable on logout/compromise. For immediate revocation on sensitive APIs: opaque tokens with introspection (cacheable for seconds), or a deny-list of `jti`/user "tokens-invalid-before" timestamps distributed via Redis or events. Key rotation via JWKS with `kid` allows invalidating all tokens signed with a compromised key.

### Q: How do you secure service-to-service calls?
Options in layers: network policies / mTLS (often via a service mesh like Istio/Linkerd) for transport identity; OAuth2 **client credentials** tokens with narrowly scoped permissions for authorization, obtained via Spring's `OAuth2AuthorizedClientManager` and attached by a `RestClient` interceptor; **token exchange** when the downstream must know the end user. Validate audience per service. Avoid shared static API keys.

### Q: How do you prevent IDOR (users accessing other users' resources)?
Never trust identifiers from the client alone: enforce ownership/tenancy in the query (`findByIdAndOwnerId(id, currentUser)`), use method security with domain-aware beans (`@PreAuthorize("@guard.canRead(#id)")`), or Spring Data's SpEL `?#{principal.id}` in queries, plus tests per endpoint for cross-tenant access. For multi-tenancy, apply a tenant filter globally (Hibernate filters / row-level security in Postgres).

### Q: [Core] Authentication vs authorization?
Authentication establishes **who** the caller is (password, token, certificate). Authorization decides **what** they may do (roles, scopes, ownership). In Spring Security, authentication produces an `Authentication` in the `SecurityContext`; authorization uses it in `AuthorizationFilter` and method security.
