# Openfront Auto Repair

The open-source alternative to Tekmetric.

Openfront Auto Repair runs an independent repair shop on one system: appointments and the shop's online booking, customers and vehicles with VIN decoding, repair orders, digital vehicle inspections with photos and red/yellow/green findings, estimates the customer approves by text, labor times, parts ordering, tires and core charges, warranties and comebacks, technician time clocks and efficiency, fleet accounts and receivables, payments, and the customer portal. AI agents can call suppliers, follow up with customers and build estimates through the same tools the staff use.

Built on Next.js and KeystoneJS 6 with PostgreSQL.

## Demo

| | |
|---|---|
| **Storefront** | [auto-repair.openship.org](https://auto-repair.openship.org) |
| **Dashboard** | [auto-repair.openship.org/dashboard](https://auto-repair.openship.org/dashboard) |
| **User** | `owner@northgateautocare.com` |
| **Password** | `xlHupTpJRQHR2ZlRUq6EPh` |

[Learn more →](https://openship.org/products/openfront-auto-repair)

[Documentation →](https://docs.openship.org/docs/openfront/auto-repair/)

## Status

In use on the demo above, end to end: a customer books online; staff confirm, check the car in and open a repair order; jobs are priced, sent as an estimate and authorized; technicians do the work; the invoice is finalized and paid by card, cash or check; refunds and credit memos; the vehicle is released and the day is closed against the drawer count. Parts, stock and supplier orders, the time clock and pay periods, fleet accounts and statements, reports and the accounting export are in place too.

What a growing shop would add next is listed as extension points in the backlog. [AGENTS.md](./AGENTS.md) says where everything lives and how to add a feature. Background: [docs/foundation.md](./docs/foundation.md), [docs/customers-and-scheduling.md](./docs/customers-and-scheduling.md).

## Development

```bash
npm install
DATABASE_URL=postgres://… npm run dev     # runs migrations, then Next.js
DATABASE_URL=postgres://… npm run seed    # loads the Northgate demo group (safe to run again)
npm run verify                            # typecheck, lint, unit tests, node tests
```

Seeded staff (for example `priya.shah@northgateautocare.com`) cannot sign in until an owner sets a password for them. Create the first owner at `/dashboard/init` before running the seed, or set staff passwords from the People screen.

The database tests run when `AR_TEST_DATABASE_URL` points at a disposable Postgres schema named `vitest`.

## License

MIT. See [LICENSE](./LICENSE).
