# Nepal Companion — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Admin Identity**: Verified via `/admins/{uid}` document lookup OR verified bootstrap admin email (`email_verified == true`). Never via untrusted client fields.
2. **PII Isolation**: `/users/{uid}`, `/trips/{tripId}`, `/savedDestinations/{id}`, `/user_wallets/{uid}`, `/pro_upgrade_requests/{id}`, and `/custom_prompts/{id}` are strictly private to their owner or an admin.
3. **Wallet Integrity**:
   - `credits_balance == free_credits_balance + paid_credits_balance` at all times.
   - `free_credits_balance` bounded `0..100`; `paid_credits_balance >= 0`.
   - Initial owner creation locked to `plan_tier == 'free'`, `free_credits_balance == 50`, `paid_credits_balance == 0`, `credits_balance == 50`, `subscription_expires_at == null`, `payment_provider == 'none'`.
   - Owners can NEVER delete their wallet (prevents welcome-credit farming).
   - Owners can NEVER self-upgrade `plan_tier`, extend `subscription_expires_at`, or increase `paid_credits_balance`.
   - Daily claim requires `request.time >= existing().last_daily_claim + duration.value(24, 'h')`, adding at most `+10` to `free_credits_balance`, capped at `100`.
   - Credit deduction requires `(existing().credits_balance - incoming().credits_balance) in [1, 3, 5]` and neither bucket increases.
4. **Business Verification**: Owners create listings strictly as `verificationStatus: 'pending'`, `isVerified: false`. Owners can edit listing copy/prices/images but cannot self-verify. Public reads only see `isVerified == true && verificationStatus == 'verified'`.
5. **Pro Upgrade Requests**: Created with `status: 'pending'`, matching `request.auth.token.email`, exact `amount_minor` (`449` for `NPR`, `1999` for `USD`). Only admins can approve/reject. Terminal states (`approved`/`rejected`) locked except to admin corrections.
6. **Custom Prompts (Pro Only)**: Create/update gated to active non-expired `pro` wallet (`isProUser()`) or `isAdmin()`.
7. **Immutable Audit Logs**: Admin create-only; updates and deletes are unconditionally denied (`if false`).
8. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update; `createdAt` immutable.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unverified email write**: `request.auth.token.email_verified = false` creating `/users/u1`.
2. **Wallet self-upgrade**: Owner updating `/user_wallets/u1` with `{ plan_tier: "pro", paid_credits_balance: 2500, credits_balance: 2550 }`.
3. **Wallet welcome inflation**: Creating `/user_wallets/u1` with `{ free_credits_balance: 100, credits_balance: 100 }`.
4. **Wallet farming delete**: Owner calling `delete` on `/user_wallets/u1`.
5. **Early daily claim**: Owner claiming `+10` when `request.time < last_daily_claim + 24h`.
6. **Arbitrary credit deduction/increase**: Owner updating `/user_wallets/u1` with `credits_balance` delta `-10` or `2`.
7. **Shadow field injection**: Creating `/businesses/b1` with extra ghost key `adminOverride: true`.
8. **Business self-verification**: Owner creating/updating `/businesses/b1` with `{ isVerified: true, verificationStatus: "verified" }`.
9. **Spoofed Pro request amount**: Creating `/pro_upgrade_requests/r1` with `{ region_currency: "USD", amount_minor: 1 }`.
10. **Free user creating Pro persona**: User with `plan_tier: "free"` creating `/custom_prompts/p1`.
11. **PII cross-read**: Authenticated user `u2` reading `/users/u1` or listing `/trips` without `ownerId == 'u2'`.
12. **Audit log tampering**: Admin attempting `update` or `delete` on `/auditLogs/l1`.
