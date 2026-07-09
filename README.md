# Meridian Clinic — Appointment Booking System

A full-stack clinic appointment booking system built for the Web Programming II
final project. Patients browse doctors, see real open time slots, and book
appointments; doctors set their weekly hours and manage the resulting booking
queue (confirm, decline, complete, mark no-show).

---

## Table of contents

- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Setup & run instructions](#setup--run-instructions)
- [Demo accounts](#demo-accounts)
- [Database schema](#database-schema)
- [Security implementation](#security-implementation)
- [API](#api)
- [Testing](#testing)
- [Extra features beyond course scope](#extra-features-beyond-course-scope)

---

## Tech stack

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Backend framework | Express.js |
| Database | PostgreSQL |
| Frontend | Vanilla HTML / CSS / JavaScript (no framework) |
| Auth | JWT (access + refresh), bcrypt password hashing |
| Validation | express-validator |
| Logging | winston (file) + morgan (HTTP access log) |
| Testing | Jest + Supertest |
| CI | GitHub Actions |

**Architecture:** MVC. `server/src/models` (data access / SQL), `server/src/controllers`
(business logic), `server/src/routes` (HTTP routing), `client/` (the "view" —
a separate static frontend that talks to the API over HTTP, not server-rendered).

---

## Project structure

```
clinic-booking-system/
├── server/                    # Express API
│   ├── src/
│   │   ├── config/            # DB pool, logger, migration & seed scripts
│   │   ├── models/            # SQL data access (user, doctor, appointment, token)
│   │   ├── controllers/       # business logic
│   │   ├── routes/            # Express routers + validation chains
│   │   ├── middleware/        # auth, RBAC, validation, rate limiting, errors
│   │   ├── utils/             # JWT + bcrypt helpers
│   │   ├── app.js             # Express app assembly
│   │   └── server.js          # entry point
│   ├── db/schema.sql          # DDL — the source of truth for the schema
│   ├── tests/                 # Jest + Supertest integration tests
│   └── .env.example
├── client/                    # Vanilla JS frontend
│   ├── index.html             # login
│   ├── register.html          # registration (patient/doctor toggle)
│   ├── patient.html / doctor.html
│   ├── css/style.css
│   └── js/{api.js, patient.js, doctor.js}
├── docs/
│   ├── er-diagram.md          # Mermaid ER diagram + design notes
│   └── API.md                 # full endpoint reference
└── .github/workflows/ci.yml   # runs the test suite on every push
```

---

## Setup & run instructions

### Prerequisites
- Node.js 18+
- PostgreSQL 14+ running locally (or reachable via a connection string)

### 1. Clone and install
```bash
git clone <your-repo-url>
cd clinic-booking-system
npm run install:server
```

### 2. Create the database
```sql
CREATE USER clinic_user WITH PASSWORD 'clinic_pass';
CREATE DATABASE clinic_db OWNER clinic_user;
```

### 3. Configure environment variables
```bash
cd server
cp .env.example .env
```
Edit `.env` — at minimum set `DATABASE_URL` to match step 2, and set
`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` to long random strings.

### 4. Apply the schema and seed demo data
```bash
npm run db:migrate --prefix server    # applies server/db/schema.sql
npm run db:seed --prefix server       # creates 3 demo doctors + 1 demo patient
```

### 5. Run it
From the repo root, this starts the API (port 4000) and serves the client
(port 5173) together:
```bash
npm run dev
```
Then open **http://localhost:5173**.

Or run them separately:
```bash
npm run dev:server   # API on http://localhost:4000
npm run dev:client    # static client on http://localhost:5173
```

> The client is a static site (no build step) — any static server works;
> `npm run dev:client` just uses `serve` for convenience. Opening
> `client/index.html` directly via `file://` will **not** work correctly
> because cookies/CORS need a real origin — always serve it over HTTP.

---

## Demo accounts

Seeded by `npm run db:seed`. Password for all of them: **`Passw0rd!`**

| Role | Email | Notes |
|---|---|---|
| Doctor | `amara.bekele@clinic.test` | General Medicine |
| Doctor | `samuel.tesfaye@clinic.test` | Pediatrics |
| Doctor | `lidia.girma@clinic.test` | Dermatology |
| Patient | `hana.worku@example.test` | |

---

## Database schema

Full DDL: [`server/db/schema.sql`](server/db/schema.sql).
ER diagram + design rationale: [`docs/er-diagram.md`](docs/er-diagram.md).

Five tables: `users` (shared login for both roles), `doctor_profiles` (1-to-1
doctor detail), `doctor_availability` (recurring weekly template),
`appointments` (the booking itself), `refresh_tokens` (hashed, revocable JWT
refresh tokens). Double-booking is prevented at the **database level** via a
partial unique index on `(doctor_id, appointment_date, start_time)`.

---

## Security implementation

- **Hashing** — passwords hashed with bcrypt (`bcryptjs`), configurable cost
  factor via `BCRYPT_SALT_ROUNDS`. Plain-text passwords are never stored or logged.
- **Authentication** — JWT access tokens (short-lived, 15 min default) sent as
  a Bearer header; JWT refresh tokens (7 days) delivered as an `httpOnly`
  cookie so client-side JS can never read them. Refresh tokens are **rotated**
  on every use and their hash (not the raw token) is stored in
  `refresh_tokens`, so a leaked database doesn't hand out working sessions.
- **Authorization (RBAC)** — `requireRole('doctor' | 'patient')` middleware,
  plus ownership checks in controllers (a patient can only cancel *their own*
  appointments; a doctor can only act on appointments booked *with them*).
- **Logging** — `winston` writes structured JSON logs to `server/logs/`
  (`combined.log`, `error.log`); `morgan` feeds HTTP access logs through the
  same logger.
- **Input validation** — every mutating route runs an `express-validator`
  chain before the controller ever executes.
- **Rate limiting** — 20 requests/15 min on `/auth/login` and `/auth/register`
  to slow down brute-force attempts; a looser 300/15 min ceiling on the rest
  of the API.
- **Security headers** — `helmet()` on every response.

---

## API

Full reference: [`docs/API.md`](docs/API.md).

Quick summary:
- `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `GET /me`
- `GET /api/doctors`, `/doctors/:id`, `/doctors/:id/slots?date=`, `PUT /doctors/me/availability`
- `POST /api/appointments`, `GET /appointments/mine`, `GET /appointments/doctor`, `PATCH /appointments/:id/cancel`, `PATCH /appointments/:id/status`

---

## Testing

```bash
# one-time: create a separate test database
createdb -O clinic_user clinic_test_db

cd server
npm test
```

17 Jest + Supertest integration tests cover registration/login validation,
identical error messages for "no such user" vs "wrong password", RBAC
(role-gated routes return 403), the double-booking conflict (409) and its
release on cancellation, ownership checks, and appointment status-transition
rules. CI (`.github/workflows/ci.yml`) runs this suite against a real
Postgres service container on every push.

---

## Extra features beyond course scope

- Refresh-token rotation with server-side revocation (not just access tokens)
- Rate limiting on auth endpoints
- Database-level double-booking prevention (partial unique index, not just
  an application-level check)
- Structured logging to file (winston) in addition to console/morgan
- Automated integration test suite (Jest + Supertest, 17 tests)
- CI pipeline (GitHub Actions) running the suite against a real Postgres
  service container
- ER diagram with written design rationale (`docs/er-diagram.md`)
- Full API reference document (`docs/API.md`)
