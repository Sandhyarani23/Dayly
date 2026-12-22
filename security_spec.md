# Solis Firestore Security Specification

## 1. Data Invariants
- All user data is strictly isolated under `/users/{userId}` and its subcollections (`settings`, `journals`, `conversations`, `messages`, `memories`, `moods`, `media`, `reminders`, `goals`, `recaps`, `events`).
- Every document stores `ownerId` matching the `{userId}` path wildcard and `request.auth.uid`.
- Every document enforces server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
- `ownerId` and `createdAt` are immutable after creation.
- Every write operation mandates `request.auth.token.email_verified == true`.
- Messages cannot be orphaned: creation checks `exists()` on the parent conversation document.
- Every string field enforces a maximum length; every list field enforces a maximum size and first-element string check.
- Unrecognized ("ghost") fields are rejected on both create (`hasOnly`) and update (`diff().affectedKeys().hasOnly(...)`).
- Default-deny catch-all closes all unspecified paths.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Cross-user journal read**: User B attempts `get /users/userA/journals/j1`.
2. **Cross-user journal list**: User B attempts `list /users/userA/journals` without matching auth UID.
3. **Owner spoofing on create**: User A creates `/users/userA/journals/j1` with `{ ownerId: "userB" }`.
4. **Ghost field injection (Shadow Update)**: User A updates journal with `{ isAdmin: true }`.
5. **Unverified email write**: Signed-in user with `email_verified: false` attempts to create a memory.
6. **Client-forged timestamp**: User A creates a mood record with `createdAt: Timestamp(2020-01-01)`.
7. **Immutable field mutation**: User A updates a journal attempting to change `createdAt` or `ownerId`.
8. **Orphaned message write**: User A writes a message to a non-existent conversation ID.
9. **ID poisoning**: User A writes `/users/userA/journals/${'a'.repeat(300)}`.
10. **Oversized string DoW**: User A writes a journal with `title: 'x'.repeat(500)` or `content: 'x'.repeat(100000)`.
11. **Unbounded array injection**: User A writes a journal with `tags` containing 50 items.
12. **PII enumeration**: User B attempts `list /users`.
