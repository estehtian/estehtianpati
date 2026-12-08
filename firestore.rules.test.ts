// Security assertion reference for the Dirty Dozen adversarial payloads in security_spec.md.
// All 12 cases map directly to guards enforced in firestore.rules.
export const dirtyDozenCases = [
  { id: 1, name: 'Unauthenticated Read/Write', expected: 'PERMISSION_DENIED', guard: 'isSignedIn()' },
  { id: 2, name: 'Unverified Email Write', expected: 'PERMISSION_DENIED', guard: 'isVerifiedUser()' },
  { id: 3, name: 'Cross-Tenant Read (PII Leak)', expected: 'PERMISSION_DENIED', guard: 'isOwner(userId)' },
  { id: 4, name: 'Cross-Tenant Subcollection Write', expected: 'PERMISSION_DENIED', guard: 'isVerifiedOwner(userId)' },
  { id: 5, name: 'Identity Spoofing on Create', expected: 'PERMISSION_DENIED', guard: 'data.ownerId == request.auth.uid' },
  { id: 6, name: 'Shadow Field Injection', expected: 'PERMISSION_DENIED', guard: 'data.keys().hasOnly([...])' },
  { id: 7, name: 'ID Poisoning', expected: 'PERMISSION_DENIED', guard: 'isValidId(id)' },
  { id: 8, name: 'Client-Forged Timestamp', expected: 'PERMISSION_DENIED', guard: 'incoming().createdAt == request.time' },
  { id: 9, name: 'Immutable Field Mutation', expected: 'PERMISSION_DENIED', guard: 'incoming().ownerId == existing().ownerId && incoming().email == existing().email' },
  { id: 10, name: 'Terminal State Bypass', expected: 'PERMISSION_DENIED', guard: 'existing().status != "archived"' },
  { id: 11, name: 'Unbounded Array / Unsafe URL Injection', expected: 'PERMISSION_DENIED', guard: 'isBoundedStringArray(..., maxLen) && isValidHttpsUrlOrEmpty(...)' },
  { id: 12, name: 'Blanket List Query Scraping', expected: 'PERMISSION_DENIED', guard: 'existing().ownerId == request.auth.uid' },
] as const;
