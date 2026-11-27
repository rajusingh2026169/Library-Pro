# Firestore Security Rules Specification — LibraryPro Multi-Tenant SaaS

## 1. Environment & Architecture
- **Firebase Project**: `linear-attic-jsx65`
- **Firestore Database ID**: `ai-studio-librarypromodern-e93e9478-0d98-434f-a6c0-b2f89347b4c4`
- **Tenancy Model**: Multi-tenant database partitioned by `libraryId` across all operational collections.
- **Role Tiers**:
  - `SUPER_ADMIN`: Platform operator (`admin@librarypro.com` + `/super_admins/{uid}`). Full cross-tenant governance.
  - `OWNER`: Library owner/director scoped strictly to their own `libraryId`.
  - `LIBRARIAN`: Library staff scoped to their own `libraryId` (cataloging, students, seats, attendance, fees, circulation).
  - `ASSISTANT`: Desk assistant scoped to their own `libraryId` (issue/return, fee collection, student view).

## 2. Data Invariants
1. Every tenant-scoped document (`books`, `members`, `loans`, `fines`, `reservations`, `settings`, `rr_students`, `rr_seats`, `rr_plans`, `rr_payments`, `rr_attendance`, `subscriptions`, `subscriptionPayments`, `activity_logs`) MUST store a non-empty `libraryId` string.
2. `libraryId` is immutable after document creation (`request.resource.data.libraryId == resource.data.libraryId`).
3. Cross-tenant reads, updates, and deletes are strictly forbidden for non-`SUPER_ADMIN` users.
4. Public signup or library owners can NEVER write `/super_admins/{uid}` or set `role == 'SUPER_ADMIN'` in `/users/{uid}`.
5. Financial & subscription billing history (`subscriptionPayments`) cannot be permanently deleted by any client. Tenant financial ledgers (`fines`, `rr_payments`) cannot be deleted by non-`SUPER_ADMIN` users.
6. Suspended library owners (`libraries/{id}.status == 'suspended'`) can read their library profile, subscription status, payment history, and read-only tenant views, while blocked from writing restricted collections (`books`, `members`, `loans`, `reservations`, `fines`, `rr_students`, `rr_seats`, `rr_plans`, `rr_payments`, `rr_attendance`, `settings`).

## 3. Dirty Dozen Security Test Matrix
| # | Attack / Edge Scenario | Expected Rule Outcome |
|---|------------------------|-----------------------|
| 1 | Unauthenticated `list` on `libraries`, `users`, `books`, `rr_students`, `rr_payments` | **DENY** |
| 2 | Unauthenticated `get` / `list` on `subscriptionPlans` and `platform_settings` | **ALLOW** (public catalog for registration) |
| 3 | Library A Owner reads `books` or `rr_students` with `libraryId == lib_B` | **DENY** |
| 4 | Library A Owner creates `books` claiming `libraryId == lib_B` | **DENY** |
| 5 | Library A Owner mutates `libraryId` on an existing `members` document | **DENY** |
| 6 | Public user writes `/users/{uid}` with `role: 'SUPER_ADMIN'` | **DENY** |
| 7 | Non-`admin@librarypro.com` writes `/super_admins/{uid}` | **DENY** |
| 8 | Library Owner updates `libraries/{libId}.status` from `'suspended'` to `'active'` | **DENY** |
| 9 | Library Owner updates `subscriptions/{subId}` to extend `expiryDate` | **DENY** |
| 10 | Any user attempts `delete` on `subscriptionPayments/{paymentId}` | **DENY** |
| 11 | Library Staff attempts `delete` on `fines/{id}` or `rr_payments/{id}` | **DENY** |
| 12 | Suspended library staff tries to create a `loans` or `rr_students` write | **DENY** |
