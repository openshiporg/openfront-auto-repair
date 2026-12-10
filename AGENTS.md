# Openfront Auto Repair: agent rules

- NEVER build outbox/texting/email notification machinery or cron/worker services. External events = Openfront Commerce webhooks (features/webhooks) only.
- Time-based states (for example tire registration overdue) are computed on read, never by a scheduled job.

## Where things live

| What | Where |
|---|---|
| Records (Keystone lists) | `features/keystone/models/*.ts`, one file per area (`scheduling`, `repairOrders`, `estimates`, `billing`, `parts`, `labor`, `fleet`, ...), joined in `models/index.ts`. Shared field helpers: `models/domainFields.ts`. |
| Permissions | `features/keystone/access.ts` (`permissionNames`); each is a checkbox on `Role` (`models/Role.ts`). Seeded roles: `features/keystone/seed/platform.ts`. |
| Business rules | `features/keystone/lib/*.ts`, plain functions that take a unit of work: `scheduling`, `checkIn`, `repairOrders`, `authorization`, `invoicing`, `payments`, `settlement` (refunds, credit memos, day close, vehicle release), `stock`, `labor`, `reporting`, `accounting`. |
| Commands (GraphQL mutations) | `features/keystone/mutations/phase1.ts` to `phase9.ts`: 1 customers, vehicles, appointments, check-in; 2 repair orders, jobs, inspections, estimates; 3 invoices, payments, refunds, day close; 4 parts and suppliers; 5 time clock and pay periods; 6 fleet accounts; 7 messages and follow-ups; 8 assistants; 9 reports, accounting export, imports. Declared in `mutations/index.ts`. |
| Staff screens | Route: `app/dashboard/(admin)/platform/<page>/page.tsx` (a thin wrapper). Screen: `features/platform/<slice>/screens`. Menu: `features/platform/lib/navigation.ts`. Who may open a page: `features/dashboard/lib/sidebarAccess.ts`. |
| Customer pages | Routes in `app/(storefront)` (`book`, `check`, `pay/[token]`, `authorizations`, `inspections`, `portal`, `fleet`); screens in `features/storefront`; token APIs in `app/api/public` and `features/keystone/public/handlers.ts`. |
| Outside services | Adapters in `features/integrations` (`vehicle-data` = NHTSA, `parts-supplier`, `labor-guide`), cards in `features/keystone/lib/stripeGateway.ts`, files in `lib/documentStorage.ts` (S3), mail in `lib/mail.ts`. Business code calls the adapter, never the provider. |
| Example shop | `features/keystone/seed/*` (Northgate), loaded from the setup card or `npm run seed`. A real shop starts with `startOwnShop` (`mutations/setup.ts`). |

## The main workflow

Booking (`/book`, `storefront/actions/booking.ts`) makes an `Appointment`. Staff confirm it and check the car in (`lib/checkIn.ts`), which opens a `RepairOrder`. Jobs and lines are priced (`lib/pricing.ts`), sent as an `EstimateVersion` and authorized by the customer (`lib/authorization.ts`); the charge can never pass the authorized amount (`lib/ceiling.ts`). Technicians start and complete jobs. `finalizeShopInvoice` makes the `Invoice`; payments (`lib/payments.ts`, cards through `lib/cardFlow.ts`) settle it; "Vehicle picked up" (`releaseShopVehicle`) closes the order. Day close counts the drawer (`lib/settlement.ts`).

## Adding a feature the way the others are built

1. Record: add fields or a list in `features/keystone/models/<area>.ts`, then `npm run migrate:gen` (needs `DATABASE_URL`; use `timeout`, it can prompt). Commit the new folder in `migrations/`.
2. Rule: write the state change in `features/keystone/lib/<area>.ts` as a function of `(uow, actor, input)`. Throw `DomainError` with a message a shop employee can read. Call `uow.audit(...)`. No network calls inside it.
3. Command: export a resolver in `features/keystone/mutations/phaseN.ts` that calls `requirePermission(actor, ...)` and then `run(context, actor, '<name>', args.idempotencyKey, args, uow => ...)`. Declare it in `mutations/index.ts` (the type line and the `op(...)` line).
4. Screen: add the command and its argument types to `OPS` in `features/platform/actions/commands.ts`, then call it with `<ActionButton op="...">` or `useCommand('...')` (`features/platform/components`). Read data with `q()` from `features/platform/lib/server.ts`.
5. Show a button only to a role that may use it: `heldPermissions([...])` in `features/platform/lib/guard.tsx` with the same permission names the resolver requires (see `RepairOrderPage.tsx`).
6. New page: wrapper in `app/dashboard/(admin)/platform/<page>/page.tsx` using `guarded('<page>', Screen)`, an entry in `navigation.ts`, and its permissions in `PLATFORM_PAGE_PERMISSIONS`.
7. Test: rules get a unit test beside them (`*.test.ts`); commands get a database test (`mutations/phaseN.db.test.ts`, run when `AR_TEST_DATABASE_URL` is set).

## Rules of the model

- Money is integer cents in `bigint` (`*Minor` fields); labor is centi-hours; quantities are milli-units. Never `Number` on money.
- Every record that belongs to a shop carries `shop`; the organisation carries the currency and default time zone, each shop its own time zone, hours, tax and policies. Do not hard-code one shop.
- A day is the shop's calendar day (`lib/calendar.ts`), never the UTC day.
- Sensitive actions (refund over the limit, reopening a day, releasing with a balance) go through `needApproval` (`lib/approval.ts`): a second person decides.

## Run and check

- `DATABASE_URL=postgres://... npm run dev` runs migrations and starts Next.js. First owner: `/dashboard/init`.
- `npm run verify` = typecheck, lint, unit tests, node tests. Run it before pushing.
- `npm run migrate` applies migrations (the build does this too).
