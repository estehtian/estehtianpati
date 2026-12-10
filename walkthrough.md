# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated API Access | `server.ts` | 99–124 | Backend AI Studio and webhook relay routes previously accepted requests without verifying the caller's Google/Firebase session token. | High | Fixed | Added `requireVerifiedFirebaseUser` middleware verifying Firebase Auth ID tokens (`verifyIdToken`) and verified emails on all protected `/api/*` routes, paired with `authorizedFetch` in the frontend. |
| Outbound Request & Redirect Bypass | `server.ts` | 127–225 | Outbound webhook and video URL validation needed IPv4/IPv6 CIDR inspection, DNS checks, and redirect blocking. | High | Fixed | Added IPv4/IPv6 CIDR inspection, DNS resolution validation (`dns.lookup(..., { all: true })`), credential stripping, payload size/type validation, and `redirect: 'error'` on outbound `fetch`. |
| Unprotected Root & Hidden File Routes | `server.ts`, `vite.config.ts` | 426–462 | Server config, security rule files, dotfiles, and Vite source files could be requested directly without an explicit blocklist, and `sourcemap` was not explicitly disabled. | Medium | Fixed | Added a pre-route guard in `server.ts` returning HTTP `404` for dotfiles (except `/.well-known/web-app-origin-association` and `/.well-known/assetlinks.json`), `server.ts`, `.env*`, `.rules`, blueprint/spec files, and `.map` files; enabled `dotfiles: 'deny'` on production `express.static`; disabled `build.sourcemap` and added `server.fs.deny` in `vite.config.ts`. |
| Wildcard `postMessage` & Unescaped Popup JSON | `server.ts` | 352–390 | TikTok OAuth callback HTML sent `window.opener.postMessage(..., '*')` without escaping `<`, `>`, or `&` in serialized JSON. | Medium | Fixed | Bound OAuth state to a validated `openerOrigin`, escaped script-sensitive characters (`<`, `>`, `&`) via `toScriptSafeJson`, and targeted the exact trusted origin instead of `'*'`. |
| Missing Rate Limiting & Headers | `server.ts` | 83–96, 464–478 | API routes needed per-user request throttling and standard HTTP hardening headers. | Medium | Fixed | Added sliding-window per-user rate limiting (`30/min` AI, `15/min` webhook, `20/min` TikTok), disabled `x-powered-by`, added `X-Content-Type-Options`, `X-Download-Options`, `Cross-Origin-Resource-Policy: same-origin` on `/api/*`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`. |
| Unverified Email Reads & Single-Index Array Checks | `firestore.rules` | 51–56, 191–301 | Read/list rules checked `isOwner(userId)` without requiring `email_verified == true`, and `isBoundedStringArray` checked only index `0`. | Medium | Fixed | Updated `allow get` and `allow list` across `/users/{userId}` and subcollections to require `isVerifiedOwner(userId)` and checked both index `0` and index `1` string bounds in `isBoundedStringArray`. |
| Unvalidated URL & Schedule Strings in Rules | `firestore.rules`, `src/services/firestoreService.ts` | 47–49, 43–120 | Firestore writes from the client needed defensive sanitization for HTTPS URLs, `minLength` invariants, and ISO `scheduledFor` slots. | Medium | Fixed | Enforced `isValidHttpsUrlOrEmpty` and ISO datetime regex in `firestore.rules`, paired with `sanitizeHttpsUrl`, `sanitizeScheduleSlot`, and `clampMinMaxString` in `firestoreService.ts`. |
| Error Boundary Storage Key Drift | `src/components/ErrorBoundary.tsx` | 30 | Language lookup needed sync with `autotiktok_lang`. | Low | Fixed | Synced lookup to prioritize `autotiktok_lang` with safe fallback. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | `GEMINI_API_KEY`, `TIKTOK_CLIENT_KEY`, and `TIKTOK_CLIENT_SECRET` stay strictly in server-side `process.env`; never sent to or collected in the browser. |
| Source & Static File Isolation | `server.ts`, `vite.config.ts` | Dotfiles, `.env*`, server code, Firestore rule/spec files, and sourcemaps are blocked from HTTP access and excluded from production static output. |
| User Authentication & Isolation | `firestore.rules`, `src/firebase.ts` | Google Sign-In via Firebase Auth with strict verified-owner (`email_verified == true`) enforcement on all reads, queries, and writes. |
| Safe Rendering | `src/components/*` | All user and generated strings render through React's built-in JSX escaping with zero raw HTML sinks. |
| Immutable Audit Trail | `firestore.rules` | Activity logs (`/users/{userId}/runs/{runId}`) block all updates (`allow update: if false`) and enforce server timestamps (`request.time`). |

---

## PoC Verification

### 1. Direct HTTP Access to Protected Server, Rules, or Environment Files
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive File Exposure Over HTTP |
| Impact | Medium |
| Affected File | `server.ts:448` |
| Test Scenario | `GET /.env`, `GET /server.ts`, `GET /firestore.rules`, or `GET /firebase-blueprint.json` against the published host |

#### How It Was Fixed
Added an early pre-route middleware in `server.ts` ahead of Vite and `express.static(..., { dotfiles: 'deny' })`, plus `server.fs.deny` and `build.sourcemap: false` in `vite.config.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request for `/.env`, `/server.ts`, or `/firestore.rules` arrives at Express | Intercepted by pre-route guard at `server.ts:448` |
| 2 | Guard checks dotfiles (excluding allowed `/.well-known/*` PWA files), `protectedRootFiles`, `.rules`, `.env`, and `.map` | Matches blocked pattern |
| 3 | Handler immediately responds with HTTP `404` before Vite or static middleware runs | **Handled Safely** |

#### Conclusion
**Fix Verified** - Internal configuration, database rules, environment files, and source files cannot be fetched over HTTP in development or production.

---

### 2. Unauthenticated Backend & Webhook Invocation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Server-Side Sign-In Check |
| Impact | High |
| Affected File | `server.ts:99` |
| Test Scenario | `POST /api/ai-studio/ideas` and `POST /api/webhooks/dispatch` without an `Authorization: Bearer <token>` header |

#### How It Was Fixed
`requireVerifiedFirebaseUser` middleware on `/api/automations`, `/api/gemini`, `/api/ai-studio`, `/api/webhooks`, and `/api/tiktok` cryptographically verifies the Firebase Auth ID token and requires a verified Google email.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST` arrives at `/api/ai-studio/ideas` or `/api/webhooks/dispatch` | Intercepted by router middleware |
| 2 | `requireVerifiedFirebaseUser` checks `req.headers.authorization` at `server.ts:100` | Header missing or invalid |
| 3 | Middleware responds immediately with HTTP `401` before external APIs or `fetch` run | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated callers cannot invoke protected generation, TikTok, or webhook routes.

---

### 3. Server-Side Webhook SSRF via IPv6 / DNS Resolution / Redirect
#### Summary
| Field | Value |
|---|---|
| Issue Type | Outbound URL Validation & Redirect Handling |
| Impact | High |
| Affected File | `server.ts:180` |
| Test Scenario | `POST /api/webhooks/dispatch` with `webhookUrl: "https://[::1]/admin"` or a domain resolving to `169.254.169.254`, or returning a `302` redirect |

#### How It Was Fixed
Implemented `validateAndResolveExternalHttpsUrl` with bracketed IPv6 stripping, private/loopback/metadata IP blocking across IPv4 and IPv6, DNS lookup inspection of all resolved IPs, and `redirect: 'error'` on `fetch`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated request arrives at `/api/webhooks/dispatch` | Enters handler after token and rate-limit checks |
| 2 | `validateAndResolveExternalHttpsUrl` checks IP ranges and all DNS records via `dns.lookup` | Returns `null` for loopback, link-local, or private ranges |
| 3 | Handler rejects the URL with HTTP `400`; `fetch(..., { redirect: 'error' })` aborts redirects | **Handled Safely** |

#### Conclusion
**Fix Verified** - Loopback, link-local metadata, private network targets, and redirect pivots are blocked before any outbound request leaves the server.

---

### 4. Unverified Email Read & Unsafe URL / Array Injection in Firestore
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Read / Write Validation |
| Impact | Medium |
| Affected File | `firestore.rules:47, 192` |
| Test Scenario | Token with `email_verified: false` reading `/users/u1`, or client writing `webhookUrl: "javascript:alert(1)"` |

#### How It Was Fixed
Enforced `isVerifiedOwner(userId)` on all read (`get`/`list`) and write (`create`/`update`/`delete`) rules, along with `isValidHttpsUrlOrEmpty` and `isBoundedStringArray`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unverified user attempts `get` on `/users/u1` or user writes non-HTTPS URL | Enters Firestore rule check |
| 2 | `isVerifiedOwner(userId)` checks `request.auth.token.email_verified == true` and `isValidHttpsUrlOrEmpty` checks `^https://[^\s]+$` | Validation evaluates to `false` |
| 3 | Firestore rejects the operation with `PERMISSION_DENIED` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unverified email reads and unsafe URL or unbounded array writes are blocked at the database layer.
