# Zizifarm

Livestock and poultry farm management for Kenyan farms, with AI built in. Track individual animals and herds or flocks, record production and health, assign tasks to workers, manage expenses and payments (M-Pesa and Stripe), and generate PDF reports. An AI assistant answers questions about your farm data.

## Features

- **Farms and teams**: each user can belong to several farms, with a separate role on each farm (Owner, Manager, Worker, Vet, Viewer). Owners invite members by phone, and vet access can expire automatically.
- **Livestock**: cattle, goats, sheep, poultry and pigs, tracked as individual animals or as groups (herds, flocks, batches), with births, purchases, sales, deaths and transfers.
- **Production and health**: milk, eggs, weight, feed and wool logs; observations, vaccinations, treatments and checkups.
- **Tasks**: assign work, collect photo proof, verify or reject.
- **Finance**: expense requests with approval, an income and expense ledger, and payments through M-Pesa (Daraja STK Push) or Stripe Checkout.
- **Reports**: PDF farm reports.
- **AI assistant**: chat, drafts and reports, powered by Claude.
- **Realtime**: live notifications over Socket.IO.
- **Phone sign-in**: one-time codes sent by SMS through Africa's Talking.

## Tech stack

| Part | Stack |
|---|---|
| Frontend (`client/`) | React 19, Vite, Tailwind CSS 4, React Router, Recharts, Socket.IO client, Vitest |
| Backend (`server/`) | Node.js 24, Express 5, Prisma 6, PostgreSQL 16, Zod, Socket.IO, Jest + Supertest |
| Services | Anthropic (AI), Africa's Talking (SMS), M-Pesa Daraja and Stripe (payments), Cloudinary (photo uploads), Sentry (error tracking) |

## Project structure

```
zizifarm/
├── client/                 React frontend
│   └── src/
│       ├── pages/          Dashboard, Livestock, Tasks, Finance, Payments, Reports, Assistant…
│       ├── components/
│       ├── context/
│       └── api.js          API client
├── server/                 Express API
│   ├── prisma/
│   │   ├── schema.prisma   Database schema
│   │   ├── migrations/     Migrations, including CHECK constraints
│   │   └── seed.js         Local demo data
│   ├── src/
│   │   ├── app.js          Express app and route mounting
│   │   ├── server.js       HTTP + Socket.IO entry point
│   │   ├── config/         Env validation, database client
│   │   ├── routes/         auth, farms, animals, groups, finance, payments, owner, ai, reports
│   │   └── services/       sms, mpesa, stripe, ai, pdf…
│   └── tests/              Unit and integration tests
└── .github/workflows/      Frontend and backend CI
```

## Getting started

### Prerequisites

- Node.js 24 (see `.nvmrc`; run `nvm use` if you use nvm)
- PostgreSQL 16 running locally

### 1. Set up the database

Create the development and test databases:

```bash
createdb zizifarm
createdb zizifarm_test
```

### 2. Backend

```bash
cd server
npm ci
cp .env.example .env
```

Edit `server/.env`. At a minimum, set:

- `DATABASE_URL`, for example `postgresql://postgres:<password>@localhost:5432/zizifarm?schema=public`
- `JWT_SECRET` and `OTP_SECRET`: two different long random strings. You can generate each with `openssl rand -hex 32`.

Then apply the migrations and start the server:

```bash
npx prisma migrate deploy
npm run dev
```

The API runs at `http://localhost:5001`. To check it's up, open `http://localhost:5001/api/health`.

**Optional demo data:** set `NODE_ENV=development` and `SEED_DEMO_DATA=true` in `.env`, then run `npm run db:seed`. As a safety measure, seeding only runs against a database named `zizifarm` on localhost.

### 3. Frontend

```bash
cd client
npm ci
cp .env.example .env
npm run dev
```

The app runs at `http://localhost:5173`. The defaults in `.env.example` point to the local API:

```
VITE_API_BASE_URL=http://localhost:5001/api
VITE_SOCKET_URL=http://localhost:5001
```

## Environment variables (server)

Each variable is listed in `server/.env.example`. The server checks them on startup and refuses to start if the configuration is invalid.

| Variable | Purpose |
|---|---|
| `NODE_ENV`, `PORT`, `CLIENT_URL` | Runtime mode, API port (5001), and the frontend origin allowed by CORS |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET`, `OTP_SECRET` | Signing secrets. They must be different from each other. |
| `SMS_MODE` | `console` (codes are printed to the log), `sandbox` or `live` |
| `AT_USERNAME`, `AT_API_KEY` | Africa's Talking credentials |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | AI assistant |
| `MPESA_ENABLED`, `MPESA_*` | M-Pesa Daraja configuration |
| `MPESA_ENV` | `sandbox` (default) or `production`; selects `sandbox.safaricom.co.ke` or `api.safaricom.co.ke` |
| `STRIPE_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe configuration |
| `CLOUDINARY_*` | Task photo uploads |
| `SENTRY_DSN` | Error tracking (optional) |
| `DEMO_TOOLS_ENABLED` | `true` shows the owner-only **Add demo worker** button on Farm Team (email-login worker with two sample tasks). Keep `false` on real farms. |
| `SEED_DEMO_DATA` | Allows `npm run db:seed` to run |
| `TRUST_PROXY` | Number of proxies in front of the API, used for correct client IPs and rate limiting |

### SMS (Africa's Talking)

- **Local development:** `SMS_MODE=console` sends nothing and prints codes as `[LOCAL OTP] <phone>: <code>`.
- **Sandbox:** `SMS_MODE=sandbox` plus `AT_API_KEY` from your Africa's Talking sandbox app. The username is set to `sandbox` automatically.
- **Production:** `SMS_MODE=live` plus `AT_USERNAME` and `AT_API_KEY`. The server refuses to start in production with `SMS_MODE=console`.

## Testing

**Backend.** The integration tests read `server/.env.test`, which is not committed. Create it from `.env.example` and point `DATABASE_URL` at `zizifarm_test`.

```bash
cd server
npx prisma migrate deploy   # with DATABASE_URL pointing at the test database
npm test                    # unit + integration
npm run test:unit
npm run test:integration
npm run test:coverage
```

**Frontend:**

```bash
cd client
npm test
npm run lint
```

## Useful scripts

| Command (in `server/`) | What it does |
|---|---|
| `npm run dev` | Start the API with auto-reload |
| `npm run db:migrate` | Create and apply a new migration after you change `schema.prisma` |
| `npm run db:studio` | Open Prisma Studio to browse the data |
| `npm run db:seed` | Load demo data locally |
| `npm run format` | Format the code with Prettier |

## Continuous integration

GitHub Actions run on every push and pull request to `main`:

- **Backend CI:** starts a PostgreSQL 16 database, validates the schema, applies the migrations, and runs the unit and integration tests. SMS runs in console mode and payments are disabled.
- **Frontend CI:** runs the tests and the production build on Ubuntu and macOS.

## Data notes

- Money is stored as whole numbers in the smallest currency unit, so KES 2,500.00 is stored as `250000`.
- The database enforces extra rules with CHECK constraints: each production or health record belongs to exactly one animal or group, amounts are positive, egg counts are whole numbers, and transaction types are restricted to a fixed list.
- Animals and groups are soft-deleted (marked as deleted, not removed), so their history is kept.
- One-time codes are stored only as HMAC digests, never as plain text.
