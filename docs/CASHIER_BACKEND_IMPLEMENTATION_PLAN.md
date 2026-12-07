# Cashier Backend Foundation — Implementation Plan

Status: development branch only. No production Worker/D1 changes have been made.

Branch: `feature/cashier-backend-foundation`

## Current backend conventions discovered

- Hono application entry point: `backend/src/index.ts`.
- Admin session middleware: `auth` in `backend/src/security.ts`.
- Permission helper: `requirePermission(code)`.
- Admin identities live in `admins`, with roles linked by `admin_roles`.
- Permissions are resolved from `permissions`, `role_permissions`, and `admin_roles`.
- Admin audit entries use `admin_logs` through `audit()`.
- Mutating `/api/*` requests currently pass a strict allowed-Origin guard, except selected member/callback/bootstrap routes.
- Existing role middleware in `index.ts` maps route prefixes to legacy permission codes. Cashier routes must not accidentally inherit broad `transactions.manage`, `wallet.manage`, or `provider.manage` permissions.
- Existing admin session uses the `np_session` cookie. Desktop client behavior, CSRF and origin policy require a dedicated security review before cashier login is enabled.

## Work sequence

### Phase 0 — isolate the work

- All work happens on this branch.
- Do not merge to `main`.
- Do not deploy Worker.
- Do not execute migrations against production D1.
- Do not enable Digiflazz production order submission.

### Phase 1 — role and route authorization

Proposed permission codes:
- `cashier.catalog.read`
- `cashier.sell`
- `cashier.history.self`
- `cashier.recheck.self`
- `cashier.shift.manage`
- `cashiers.manage`
- `cashier.reports.all`
- `cashier.audit.read`

Role `Kasir` should receive only self-service permissions: `cashier.catalog.read`, `cashier.sell`, `cashier.history.self`, `cashier.recheck.self`, and `cashier.shift.manage`. It must not receive product management, provider, wallet, user, report-all, settings, or staff-management permissions.

Important: add a route-specific authorization middleware rather than broadening the existing prefix mapping. For every sale/history/detail/recheck request, query ownership must be constrained to the authenticated cashier ID. Admin report endpoints must use a separate permission.

### Phase 2 — staff lifecycle

Use the existing `admins` and role assignment tables, not a parallel password table. Admin-only staff management should:
- create a staff account with a Kasir role;
- activate/deactivate the account;
- revoke existing sessions on deactivation (requires a deliberate admin session-version design; do not assume current admin JWT has a persisted version);
- log creation, activation, deactivation and role changes to `admin_logs`.

Do not expose password hashes or session tokens in any response.

### Phase 3 — sale persistence and payment safety

Use the separate cashier sale ledger defined in the Windows repository's `docs/CASHIER_DATABASE_DESIGN.md`. Before migration:
- verify exact table/column types against the current migration history;
- settle whether a cash sale can exist without a member row (it should);
- define status transitions and refund approvals;
- ensure unique idempotency key scope;
- prove D1 atomicity for wallet debit + one-time authorization consumption + sale insert;
- ensure cash flow never writes to member wallet tables.

### Phase 4 — provider adapter

Provider calls must be behind an internal adapter. The adapter must:
- accept a server-generated unique provider reference;
- receive already validated product, destination and price context;
- not mutate wallet balances;
- preserve the existing Digiflazz payload signing, logging, status parsing and recheck behavior;
- never retry an uncertain provider request by creating a new provider reference.

Prepaid and postpaid flows need separate adapter methods. Postpaid inquiry/confirmation is not equivalent to prepaid purchase.

### Phase 5 — tests before enabling any route

Use a local/staging D1 database and mocked provider responses. Minimum tests:
- cashier account login, disabled account rejection, logout;
- role cannot access admin settings, products, providers, member list, wallet management or other cashier sales;
- cashier A cannot view/recheck cashier B sale;
- cash received less than selling price rejected;
- cash sale never changes member wallet;
- member wallet sale without authorization rejected;
- expired, replayed, mismatched member authorization rejected;
- insufficient wallet rejected without sale/provider request;
- same idempotency key returns the same sale;
- same key with changed request conflicts;
- concurrent double-click creates only one sale and one provider order;
- provider pending/timeout never creates a second order;
- failed provider payment refund is recorded once;
- staff deactivation blocks new sessions and invalidates active sessions;
- audit event created for every sensitive operation.

## Desktop client security note

The current Windows prototype sends the existing panel origin as an HTTP Origin header because the Worker currently applies an exact origin allow-list to mutating admin routes. This is only a prototype compatibility workaround, not a final desktop security design.

Before cashier login is enabled, choose and test a proper native-client authentication pattern:
- secure session cookie handling with CSRF protection and an explicit native client policy; or
- short-lived, audience-bound desktop access tokens with refresh/revocation controls.

Do not treat a spoofable Origin header as proof of a trusted desktop application. Do not add a permissive wildcard origin. CORS is not an authorization mechanism.

## Exit criteria

This branch is not ready for merge until:
1. migration review and local/staging tests pass;
2. route authorization and ownership tests pass;
3. provider mock tests pass for all status paths;
4. the desktop authentication model is approved;
5. the complete diff is reviewed for unintended changes.

No implementation in this plan is active in production.

## Progress update — permission seed prepared

A new additive migration draft now exists at `database/migrations/0023_cashier_role_permissions.sql`.

It creates the `Kasir` role and seven initial permission codes. Migration 0025 later adds the self-service shift permission. The combined role grants only:
- `cashier.catalog.read`
- `cashier.sell`
- `cashier.history.self`
- `cashier.recheck.self`
- `cashier.shift.manage`

The following remain unassigned to Kasir: `cashiers.manage`, `cashier.reports.all`, and `cashier.audit.read`.

The migration is committed only to this development branch. It has not been run against local, staging, preview, or production D1. The existing global route-prefix permission middleware still needs a dedicated cashier-route branch before any cashier API route is registered; do not expose endpoints until that mapping and ownership checks are implemented and tested.

## Progress update — explicit cashier authorization helper

Added `backend/src/cashier-security.ts` on this branch.

- `requireCashierPermission(code)` checks the exact cashier permission after the existing authentication middleware.
- It does not infer cashier access from the legacy `transactions.manage` route-prefix permission.
- `authenticatedCashierId(admin)` provides the authenticated staff ID for self-service ownership filters.
- Self-service routes must never accept a cashier owner ID from request JSON or query parameters.
- No route has been registered and no live endpoint behavior has changed.

### Integration gate still required

Before registering routes, each handler must use explicit query scoping:
- list: `WHERE cashier_admin_id = ?` with the ID from the authenticated session;
- detail/recheck: match both sale ID and authenticated cashier ID;
- admin-wide reports: a separate endpoint with `cashier.reports.all`, never reuse the self-service query;
- no cashier-provided ID may override the session identity.

The current global middleware in `index.ts` still needs a careful route exception/authorization design. Do not add `/api/cashier/*` to the global allow/skip list. Do not rely on CORS or Origin as authentication.

### Verification status

The helper is source-reviewed against `Admin` in `backend/src/types.ts`. A TypeScript build and automated tests have not yet been run. No Worker deployment, D1 migration, or production write has occurred.


## Progress update — isolated cashier catalog foundation

- Added `backend/src/cashier-catalog.ts` as a separate Hono sub-router.
- It requires the existing admin session and the exact `cashier.catalog.read` permission.
- It exposes only active products and categories, applies the current server-side price-rule precedence, and returns no provider credentials or internal configuration.
- It is intentionally **not imported or mounted** in `backend/src/index.ts`. The current global legacy permission gate must be adjusted safely in a later reviewed integration step before mounting, otherwise the new cashier role could be rejected by the legacy permission mapping.
- Added `backend/src/cashier-security.test.ts` covering exact permission allow/deny, unauthenticated denial, Super Admin policy, and authenticated owner identity.
- Neither the test suite nor TypeScript typecheck has been executed in this environment. No Worker deploy, D1 migration, live transaction, APK, or production panel change was performed.


## Progress update — cashier payment domain validation

- Added `backend/src/cashier-domain.ts` with pure validation/calculation for the two approved cashier payment methods: cash and member wallet.
- Cash handling uses integer rupiah values, rejects invalid/unsafe amounts and underpayment, and calculates change without floating-point arithmetic.
- Member-wallet authorization must be a server-loaded verified record bound to the same member, quote, and amount; it must be unexpired and unused.
- The helper does not debit a wallet, consume an authorization, create a sale, or call Digiflazz. Those actions require a later atomic persistence/settlement design.
- Added `backend/src/cashier-domain.test.ts` for exact cash, change, underpayment, invalid amounts, missing/mismatched/expired/reused member authorization.
- These files are only on `feature/cashier-backend-foundation`. Tests and typecheck have not been run. No endpoint is mounted, no D1 migration applied, and no production system touched.


## Progress update — isolated cashier account management API

Added `backend/src/cashier-staff-admin.ts` as a development-only Hono router. It is not imported or mounted in `index.ts`.

Implemented in the isolated router:
- List accounts assigned to the dedicated `Kasir` role, without returning password hashes.
- Create a cashier login using the existing `admins` + `admin_roles` tables and the existing PBKDF2 password hash function.
- Validate username, display name, optional email, and minimum password length.
- Change cashier display name and active/inactive/blocked status.
- Require the exact `cashiers.manage` permission and write admin audit events.
- Prevent an operator from changing their own account through this endpoint.

Important boundaries:
- The additive role migration has not been applied, so account creation intentionally returns a service-unavailable response until the `Kasir` role exists in the target database.
- The router is not active; the current global legacy permission middleware and route mounting strategy still need a reviewed integration change.
- The current admin session model is reused, so each employee signs in with their own username/password from any authorized workstation. This design does not rely on spoofable MAC addresses or claim a device lock.
- No Windows app integration, D1 migration, Worker deployment, or production write has occurred.

Verification: source has been inspected, but TypeScript typecheck and Vitest have not been run.


## Progress update — login and legacy permission gate review

A read-only review of the existing authentication flow found:

- `POST /api/auth/login` already accepts accounts from the shared `admins` table and creates an admin-audience session cookie.
- `GET /api/auth/me` runs the existing `auth` middleware, which reloads the account and permission codes from D1 on each request.
- Because `auth` checks that the account status is `active` on every request, setting a cashier to `inactive` or `blocked` prevents subsequent authenticated requests even if the employee still has an old session cookie. This is stronger than the earlier assumption that a separate admin session-version field is immediately required for staff deactivation.
- The global legacy permission middleware currently assigns unclassified paths the `dashboard.read` permission. A Kasir account does not receive that permission, so simply mounting a cashier sub-router under `/api/cashier/*` would still be denied before the sub-router's exact `cashier.*` permission middleware runs.

Required integration design before mounting:

1. Add a narrowly scoped exception in the legacy permission middleware for only the `/api/cashier/*` namespace. Do not skip the global origin guard, authentication, or cashier sub-router authorization.
2. Every cashier sub-router must run `auth` and then require its exact `cashier.*` permission. No cashier endpoint may be registered outside that namespace.
3. Keep the current allowed-Origin/CSRF policy review separate from authorization. A native desktop client must not be trusted solely because it sends the web panel's Origin value.
4. The existing login endpoint may authenticate a cashier account, but the desktop client must branch by returned role and must not call admin dashboard APIs for a Kasir account. A dedicated cashier home endpoint should return only cashier-safe summary data.
5. Staff disablement already blocks subsequent requests because `auth` re-reads active status from D1. Any future long-lived token design must preserve equivalent revocation behavior.

This review changed documentation only. No source routes were mounted, no migration was run, and no production system was changed. Typecheck and automated tests remain outstanding.


## Progress update — cashier route namespace integration (branch only)

The route integration gate has now been implemented on this development branch:

- `/api/cashier/*` and `/api/cashiers/*` pass through the existing authentication check but skip only the legacy route-prefix permission-code mapper.
- The existing HTTPS Origin guard and CORS policy remain unchanged.
- `/api/cashier/*` is mounted to the cashier catalog router. It now includes `GET /api/cashier/me`, which returns only the authenticated account's safe identity fields and its `cashier.*` permission codes, plus the existing restricted catalog endpoint.
- `/api/cashiers/*` is mounted to the staff-management router, which still requires the exact `cashiers.manage` permission.
- Both sub-routers run the existing `auth` middleware and enforce route-specific permissions. No broad legacy permission such as `transactions.manage` is granted to Kasir.

Important runtime boundary:
- The role/permission migration is still not applied to any database. Until a separately approved staging migration exists, ordinary Kasir accounts will not have these permission codes and the new endpoints will deny access.
- Route mounting here changes only the feature branch source. It does not change the deployed Worker or production D1.
- The current desktop Origin-header workaround is not approved as a final native-client security model. Do not treat it as proof that the Windows app is trusted.

Verification still required: run TypeScript typecheck, Vitest, and isolated local/staging integration tests. No provider order, wallet debit, production write, or deployment has been performed.


## Progress update — isolated POS persistence schema

Added additive migration `0024_cashier_pos_storage.sql` on this feature branch. It defines three new tables without altering the existing member transaction or wallet tables:

- `cashier_quotes`: immutable server-calculated price/cost snapshot, cashier owner, product, destination, payment method, optional member, expiry and one-time consumption state.
- `cashier_sales`: cashier-owned POS record, quote uniqueness, payment details, cash received/change, profit snapshot, provider reference/status and per-cashier idempotency key.
- `cashier_member_authorizations`: member/quote/amount-bound approval state with only a token hash stored, expiry and one-time consumption markers.

Safety properties intended by this schema:
- Cashier identity is a foreign key to the authenticated admin account.
- A quote can back at most one sale; a cashier idempotency key cannot create duplicate sales.
- Cashier sale records are separate from `transactions` and `wallet_ledger`; no existing member purchase or Digiflazz callback path is modified.
- Raw member authorization tokens are not stored in D1.

Not implemented yet: quote issuance API, member-side approval/QR flow, atomic wallet debit + ledger posting, provider submission/recheck adapter, sale history and receipt endpoints. The new migration has not been applied or tested against D1. A sale must not be enabled until those operations are implemented with atomic/idempotent semantics and tested in isolated staging.

No D1 migration was executed and no Worker was deployed.


## Progress update — quote issuance and cashier-owned history (API skeleton)

Added `backend/src/cashier-pos.ts` and mounted it under `/api/cashier` on this feature branch:

- `POST /api/cashier/quotes` requires exact `cashier.sell`, validates product/destination/payment method, reads the active product and current server-side price rule, validates an active member for wallet-payment quotes, then stores a five-minute quote snapshot owned by the authenticated cashier.
- `GET /api/cashier/history` requires exact `cashier.history.self` and filters exclusively by the authenticated cashier ID. Supports bounded pagination and status filtering.

Important limitations: quote creation does not debit a member wallet, consume authorization, create a sale, or contact Digiflazz. The history endpoint will remain empty until a separately implemented sale-commit flow exists. The quote API currently uses the same general price-rule precedence/formula as the cashier catalog, but this must be validated against production pricing cases and schema migrations in isolated staging before use. No migration was applied, no tests/typecheck were run, and no deployment occurred.

Next required work before a sale can be enabled: member-authenticated approval/challenge endpoints, robust one-time token hashing/verification, atomic wallet debit + wallet ledger + quote consumption + sale insert, and an idempotent provider submission/reconciliation design. Do not enable a payment button before those are complete.


## Progress update — member-authenticated QR approval

Added the first member-side approval flow on the feature branch:

- Cashier `POST /api/cashier/quotes/:id/authorization`: creates a random 256-bit opaque token for a member-wallet quote, stores only its SHA-256 hash, and returns the raw token once for QR rendering. The challenge expires no later than two minutes or the quote expiry. A previous pending challenge is revoked; a second active approval is blocked.
- Cashier `GET /api/cashier/quotes/:id/authorization`: owner-scoped status polling; the authenticated cashier can see pending/approved/expired state, not the raw token.
- Member `POST /api/member/cashier/authorizations/preview`: requires the member's own Bearer session and matching member ID; returns product, destination, amount and expiry without approving.
- Member `POST /api/member/cashier/authorizations/approve`: requires the same member session and explicit app confirmation; conditional update only approves a pending, unexpired authorization for an open quote belonging to that member.

The QR token is bound to the intended member in D1 and cannot be approved from another member account. It is not a password and does not debit the wallet. The member app must display the preview and ask for a clear confirmation before calling approve.

Still not implemented: atomic quote consumption + wallet debit + wallet ledger + cashier sale insert, idempotent sale commit, provider submission/recheck, and receipt output. No migration has been applied, no D1 operation has been run, no typecheck/tests were run, and no Worker deployment occurred. The Windows app and Android member app have not yet been wired to these endpoints.

## Progress update — transaction, wallet, and provider lifecycle audit (read-only)

A deeper read-only audit of the existing member purchase and settlement code establishes the following constraints for the cashier implementation:

1. **Member prepaid purchase is not a reusable cashier endpoint.** It requires a member session, checks the production provider gate, creates a row in the existing `transactions` table, debits the member wallet, posts a `wallet_ledger` debit, allocates a provider reference from `transaction_sequences`, and then submits Digiflazz. Calling it from a cashier flow would incorrectly model a cash sale as a normal member purchase and could debit the member again.
2. **Wallet debit is a multi-statement D1 batch.** The existing member path uses a conditional `UPDATE wallets ... balance>=amount`, then dependent statements guarded by SQLite `changes()=1` to allocate a reference, insert the transaction and ledger row. The cashier equivalent must bind the approved authorization to the same quote/member/amount inside this atomic reservation; a separate pre-check followed by a debit is not sufficient.
3. **Refunds are currently coupled to `transactions`.** `settleTransaction()` only updates pending rows in `transactions`, records status history and notifications, and credits a wallet refund once using a `transaction_refund` ledger reference. It does not settle `cashier_sales`. A cashier implementation must not call it with a cashier sale ID or create a fake member transaction just to reuse it.
4. **Provider timeouts are uncertain, not failures.** The existing prepaid path retains the debit and pending transaction on pending/unknown/network timeout. It relies on the same provider reference for later status checks. The cashier flow must preserve this rule: never release member funds or create a second provider order solely because a request timed out.
5. **Postpaid is a separate workflow.** Existing postpaid handling requires a successful, unexpired inquiry and then a one-time payment reservation using the inquiry reference. A generic prepaid sale endpoint must reject postpaid products; cashier postpaid requires its own inquiry snapshot, confirmation, one-time payment and reconciliation path.

### Required cashier sale lifecycle before implementation

- Validate the quote belongs to the authenticated cashier, remains open and unexpired, and still matches the selected payment method.
- Validate an idempotency key and atomically reserve exactly one sale against the quote.
- For cash: validate received cash and calculate change on the server; do not create a wallet debit.
- For member wallet: in one D1 batch, conditionally consume the exact approved authorization, debit the bound member wallet only if sufficient, insert one debit ledger row tied to the cashier sale, consume the quote and insert the sale reservation. Every dependent statement must be guarded by the preceding statement's change count. If any required statement does not change exactly one row, return a conflict and do not call the provider.
- Allocate a provider reference from the existing global `transaction_sequences` in that same reservation batch, so provider references remain in the same namespace as existing transactions. Persist it before making the network request.
- Submit prepaid to Digiflazz only after the reservation is durably stored. Store terminal/pending/unknown provider results against the cashier sale. Reconciliation must use the original provider reference and must never resubmit a new order for an uncertain result.
- On confirmed failure, mark the cashier sale failed and issue a single idempotent wallet refund only for `member_wallet` payments. A cash sale has no wallet to refund; its receipt/status must make the failure and required cash return explicit for the cashier.
- Keep cashier sale status and ledger references distinct from member `transactions`, while recording enough audit data for admin reporting.

### Scope and verification gates

- Implement and test **prepaid cashier sales first**. Do not enable postpaid, PLN inquiry/payment, or other multi-step products through this endpoint; design their separate flows after the prepaid lifecycle is proven.
- Before coding the reservation batch, inspect the exact migration/schema constraints and test D1 `batch()`/SQLite `changes()` ordering in an isolated local database.
- Add unit tests for payment validation and integration tests for duplicate requests, insufficient wallet balance, expired/replayed authorization, concurrent attempts, provider timeout, confirmed failure/refund, and duplicate settlement.
- No sale-commit endpoint has been implemented in this audit. No wallet has been debited, no provider request has been sent, no D1 migration has been applied, and no Worker has been deployed.


## Progress update — isolated cashier settlement decision rules

Added `backend/src/cashier-settlement.ts` and `backend/src/cashier-settlement.test.ts` on the feature branch.

The pure decision layer now makes the required outcomes explicit:
- Provider `pending` or `unknown`: do not refund member wallet and do not imply that a new provider order may be sent.
- Confirmed provider `failed`: request a one-time wallet refund for `member_wallet`, or explicitly require cash return for `cash`.
- Confirmed `success`: mark terminal without refund.
- Already terminal sale: do not settle or refund again.

This is decision logic only, not the D1 settlement implementation. The eventual handler must still use a conditional status transition and insert the refund ledger row atomically so duplicate callbacks/rechecks cannot credit twice.

Added six unit cases for pending, unknown, confirmed failure for both payment methods, duplicate terminal settlement, and success. Tests/typecheck have not been run in this environment. No D1 migration, Worker deployment, provider request, wallet debit, or production write has occurred.


## Progress update — guarded cashier sale reservation primitive

Added `backend/src/cashier-sale-reservation.ts` and its input-validation tests.

The new server-side reservation primitive is isolated and is **not yet mounted to an HTTP route**. It currently:
- validates cashier/quote IDs, timestamp, idempotency key and mutually exclusive cash/member-wallet input shapes;
- checks that the quote belongs to the authenticated cashier, is open, unexpired and uses the requested payment method;
- rejects cash underpayment before allocating a provider reference;
- allocates a provider reference from the existing shared `transaction_sequences` namespace;
- for cash, consumes the quote and inserts a separate `cashier_sales` row with server-calculated change;
- for member wallet, requires the exact approved authorization to match the quote/member/amount, checks sufficient wallet balance, debits the wallet, consumes the authorization and quote, inserts the cashier sale, and posts a distinct `cashier_sale_purchase` wallet-ledger entry;
- gates each dependent D1 batch statement with `changes()=1`, and returns a conflict rather than authorizing provider submission if the reservation chain does not complete;
- returns the existing sale for an already-used cashier idempotency key rather than creating a second reservation.

The ledger schema was checked: `wallet_ledger` permits distinct reference types and enforces `UNIQUE(reference_type, reference_id)`. The shared provider sequence schema is also confirmed to use a single row with `id=1`.

Important remaining work before this primitive can be used:
1. Add an HTTP sale-commit handler that calls it only after validating quote ownership and the full request.
2. Add local D1 integration tests for `batch()`/SQLite `changes()` behavior, concurrent duplicate requests, insufficient balance, expired/replayed authorization and rollback/error cases.
3. After a successful durable reservation only, call the existing Digiflazz prepaid adapter with the allocated reference; never call it on a failed reservation or retry an uncertain request with a new reference.
4. Implement a separate cashier-sale settlement/refund function; do not reuse `settleTransaction()`.
5. Wire the Windows app and member QR approval UI only after backend tests pass.

Verification: five pure input-validation cases were added, but no tests or TypeScript typecheck have been run. This primitive is not imported by the active router. No D1 migration was applied, no wallet was debited, no provider request was sent, and no Worker was deployed.


## Progress update — prepaid cashier commit and status recheck routes

The cashier POS router now contains:
- `POST /api/cashier/sales/commit`: checks production gate, relay and encrypted Digiflazz credentials before reserving payment; validates cashier-owned quote and prepaid product; reserves a separate cashier sale; marks it queued once; submits the original provider SKU/destination/reference; records the provider response; and applies cashier-specific settlement.
- Duplicate idempotency requests return the existing sale and do not submit a second provider order.
- A timeout/uncertain relay response is stored as `unknown`; it does not refund a member wallet or generate a new provider reference.
- Confirmed provider failure refunds member-wallet sales through a separate D1 batch and `cashier_sale_refund` ledger reference. Cash failures explicitly tell the operator to return the physical cash; no artificial wallet credit is created.
- `POST /api/cashier/sales/:id/recheck`: cashier-owner scoped, limited to queued/pending/unknown prepaid sales, uses the same provider reference, applies the 60-second status-check gate, and refuses checks beyond the provider's 90-day safety window. It does not create a new sale/order.

Added `backend/src/cashier-sale-settlement-db.ts` to keep POS sale settlement isolated from member `transactions`. Terminal status transitions and member-wallet refunds are performed in one D1 batch; refund ledger reference type is `cashier_sale_refund`. The code requires an existing wallet row before transitioning a wallet-paid failed sale.

Local SQL behavior check: the reservation and refund statement sequences were reproduced against SQLite with fixture tables. The successful wallet reservation produced one debit ledger row and reduced the balance once; confirmed failure restored the balance once and produced one refund ledger row. This is a focused SQLite simulation, not a Cloudflare D1 integration test.

Still outstanding before production use:
1. Run the real backend Vitest suite and TypeScript typecheck.
2. Add Cloudflare D1/Miniflare integration tests for concurrent requests, rollback, duplicate keys, authorization replay/expiry, refund uniqueness, and failure after reservation but before provider dispatch.
3. Implement a safe recovery path for a sale left in `created` if the Worker stops between durable reservation and queue transition. Do not blindly retry a sale in `queued` or `unknown`.
4. Add member APK QR scan/preview/approve UI and Windows cashier QR/payment/recheck UI.
5. Apply additive migrations only after test and review approval.

No migration was applied, no Worker was deployed, and no production wallet or provider transaction was touched. The new commit/recheck routes are code on the feature branch only and have not been verified by a TypeScript build or Cloudflare D1 runtime.


Follow-up hardening: the commit route now checks the cashier-scoped idempotency key before rejecting a consumed quote. A legitimate retry therefore receives the already-recorded sale, while reuse of the same key for a different quote returns conflict. This early-return path never contacts Digiflazz.


## Progress update — admin cashier monitoring APIs

The cashier admin router now also provides:
- `GET /api/cashiers/sales`: paginated all-cashier sale list, with date/status/cashier filters and product/cashier details.
- `GET /api/cashiers/reports`: aggregate totals, successful revenue/profit, unresolved/failed counts, payment-method totals, per-cashier performance and daily totals.
- `GET /api/cashiers/activity`: recent `cashier.*` audit events.
- Permissions are separated: staff account management requires `cashiers.manage`, reporting/sales list requires `cashier.reports.all`, and activity requires `cashier.audit.read`. Super Admin remains allowed through the existing permission middleware.

The existing staff create/update endpoints now apply their permission individually rather than forcing report readers to also have staff-management permission. These endpoints are code-only on the feature branch; no migration or deployment has occurred.


## Progress update — safe recovery for pre-dispatch reservations

Added `POST /api/cashier/sales/:id/resume` on the feature branch.

Recovery rules:
- The route is cashier-owner scoped and requires `cashier.sell`.
- It accepts only a sale whose persisted status is `created`. In the implemented lifecycle, `created` is written by the durable reservation batch before the separate compare-and-set transition to `queued`; the provider adapter is called only after that transition.
- The route rechecks current product eligibility, production enablement, relay configuration and Digiflazz credentials before attempting recovery.
- A conditional `created -> queued` update is the single dispatch gate. Only the request that changes exactly one row may call Digiflazz; concurrent attempts lose the gate and do not send an order.
- The original persisted provider reference, SKU and destination are reused.
- `queued`, `pending`, and `unknown` are never eligible for resume. They may already have reached the provider and must use the existing status-check route with the same reference.
- If preflight fails, the row stays `created`; no new order is submitted. If the provider result becomes uncertain after the queue transition, the sale becomes `unknown` and must be rechecked, not resumed.

Added a pure recovery-state predicate and unit cases proving only `created` is eligible. These tests have been added but not executed. The new endpoint has not been typechecked or integration-tested against D1. No migration, Worker deployment, or production transaction was performed.


## Progress update — server-authoritative cashier shifts (development only)

Added migration draft `database/migrations/0025_cashier_shifts.sql` and mounted `backend/src/cashier-shifts.ts` under the isolated cashier namespace.

Endpoints:
- `GET /api/cashier/shifts/current`
- `POST /api/cashier/shifts/open`
- `POST /api/cashier/shifts/:id/close`
- `GET /api/cashier/shifts/history`

Safety rules implemented:
- The owner is derived from the authenticated admin session; request bodies cannot choose a cashier ID.
- A partial unique index permits only one open shift per cashier.
- Cash values must be non-negative safe integers.
- Close is idempotent: a repeated request returns the original closed record and cannot overwrite the cash count.
- Shift close is blocked while the shift has any `created`, `queued`, `pending`, or `unknown` sale.
- The close update itself contains the unresolved-sale guard, so a concurrent sale reservation cannot slip in between a preliminary check and close.
- Cash expected is opening cash plus successful cash-sale selling prices only. Member-wallet sales and non-terminal/failed sales do not increase physical cash.
- POS reservation now requires a current active shift and writes the server-selected shift ID into the sale row. The active-shift condition is rechecked in the same D1 batch gate that allocates the provider reference.

Regression tests were added to `tests/sqlite_workflows_test.py` for least-privilege shift permission seeding, one-open-shift uniqueness, cash reconciliation, close idempotency, and unresolved-sale close rejection. These tests are authored but have not been run against the full repository fixture or Cloudflare D1.

The Windows client now contains shift API methods and controls for opening, closing, viewing current status, and showing recent shift history. The UI and API code have not yet been compiled or integration-tested together.

Migration 0025 remains un-applied. No production D1, Worker, Digiflazz setting, or member transaction was changed.


## Progress update — admin shift reconciliation summary

The admin-wide cashier report endpoint now returns a shift summary for the selected date range: total shifts, active shifts, closed shifts, count of closed shifts with a cash difference, and net cash difference. The Windows admin report page displays this summary and includes it in the printable report. This addition is source-only and still needs TypeScript compilation, WPF compilation, and staging integration tests.


Admin shift detail listing is also available in the development branch at `GET /api/cashiers/shifts`, protected by `cashier.reports.all`, with date/status filters, pagination, per-cashier identity, opening/closing/expected cash, variance, sales count, and unresolved count. The Windows reports page now has a Rincian Shift action. It is not production-enabled.
