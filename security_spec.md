# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`automations`, `posts`, `replyRules`, `runs`) belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Every subcollection document stores `ownerId == userId` and `ownerId` is immutable after creation. On `/users/{userId}`, both `uid` and `email` are immutable after creation.
3. Subcollection reads and writes verify the parent `/users/{userId}` document exists (`get()` / `exists()` Master Gate) except on `list` queries where `resource.data.ownerId == request.auth.uid` is enforced without `get()` calls.
4. All document IDs (`userId`, `automationId`, `postId`, `ruleId`, `runId`, and relational `automationId` / `postId` references) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. All `createdAt` and `updatedAt` timestamps must equal `request.time`. `createdAt` is immutable on update.
6. Posts with `status == 'archived'` are terminal and cannot be modified via update. `scheduledFor` must conform to ISO date/datetime format (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`).
7. Run logs (`/users/{userId}/runs/{runId}`) are append-only immutable records (`update` is denied).
8. Array fields (`hookVariants`, `visualCues`, `hashtags`) are strictly bounded in length (`<= 5`, `<= 12`, `<= 15`) and checked for string element types.
9. All stored URL fields (`photoURL`, `defaultWebhookUrl`, `webhookUrl`) must be empty or strict `https://` URLs with no whitespace (`<= 512` chars).
10. Backend `/api/*` AI Studio and webhook relay routes verify a Google/Firebase ID token (`verifyIdToken`) with `email_verified == true`, apply per-user rate limits, and perform DNS-resolved SSRF filtering with redirect blocking.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/u1/automations/a1` (or invoking `/api/*` without a Bearer token).
2. **Unverified Email Write**: `request.auth.uid == 'u1'` with `email_verified: false` creating `/users/u1/automations/a1`.
3. **Cross-Tenant Read (PII Leak)**: `request.auth.uid == 'u2'` reading `/users/u1` (contains email PII).
4. **Cross-Tenant Subcollection Write**: `request.auth.uid == 'u2'` creating `/users/u1/posts/p1` with `ownerId: 'u2'`.
5. **Identity Spoofing on Create**: `request.auth.uid == 'u1'` creating `/users/u1/automations/a1` with `ownerId: 'u2'`.
6. **Shadow Field Injection**: `request.auth.uid == 'u1'` creating `/users/u1` with extra key `isAdmin: true`.
7. **ID Poisoning**: `request.auth.uid == 'u1'` creating `/users/u1/posts/../../evil` or 200-char ID or invalid `postId` reference.
8. **Client-Forged Timestamp**: `request.auth.uid == 'u1'` creating `/users/u1/posts/p1` with backdated `createdAt`.
9. **Immutable Field Mutation**: `request.auth.uid == 'u1'` updating `ownerId`, `email`, or `createdAt`.
10. **Terminal State Bypass**: `request.auth.uid == 'u1'` updating a `/users/u1/posts/p1` whose `existing().status == 'archived'`.
11. **Unbounded Array / Unsafe URL Injection**: `request.auth.uid == 'u1'` creating `/users/u1/posts/p1` with 50 hashtags, or setting `webhookUrl: 'javascript:alert(1)'` / `'http://169.254.169.254/'`.
12. **Blanket List Query Scraping**: `request.auth.uid == 'u2'` querying `collectionGroup` or `/users/u1/posts` without owning `resource.data.ownerId`.
