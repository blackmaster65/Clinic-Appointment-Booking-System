# API Reference

Base URL: `http://localhost:4000/api`

Authenticated requests send `Authorization: Bearer <accessToken>`.
`POST /auth/login` and `/auth/register` also set an `httpOnly` refresh-token
cookie, scoped to `/api/auth`, used only by `POST /auth/refresh`.

---

## Auth — `/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/register` | — | Create a patient or doctor account. Doctors must also send `specialty` (and optionally `bio`, `consultationFee`, `yearsExperience`). |
| POST | `/login` | — | `{ email, password }` → `{ user, accessToken }` + refresh cookie. |
| POST | `/refresh` | refresh cookie | Rotates the refresh token, returns a new `accessToken`. |
| POST | `/logout` | refresh cookie | Revokes the current refresh token. |
| GET | `/me` | Bearer | Returns the logged-in user's profile. |

**Register body**
```json
{
  "fullName": "Jordan Alemu",
  "email": "jordan@example.com",
  "password": "Passw0rd1",
  "role": "patient",
  "phone": "+251911234567"
}
```

---

## Doctors — `/doctors`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/` | — | List doctors. Optional `?specialty=` filter (partial match). |
| GET | `/me` | Bearer (doctor) | The logged-in doctor's own profile + availability template. |
| GET | `/:doctorId` | — | A single doctor's public profile. |
| GET | `/:doctorId/availability` | — | Raw weekly availability template. |
| GET | `/:doctorId/slots?date=YYYY-MM-DD` | — | Concrete open slots for a specific date (template minus existing bookings). |
| PUT | `/me/availability` | Bearer (doctor) | Replaces the doctor's weekly template. Body: `{ "slots": [{ "dayOfWeek": 1, "startTime": "09:00:00", "endTime": "13:00:00", "slotDurationMinutes": 30 }] }`. `dayOfWeek` is 0 (Sunday) – 6 (Saturday). |

---

## Appointments — `/appointments`

All routes require `Authorization: Bearer <accessToken>`.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/` | patient | Book a slot: `{ doctorId, appointmentDate, startTime, endTime, reason? }`. Returns `409` if the slot was just taken. |
| GET | `/mine` | patient | The logged-in patient's appointment history. |
| GET | `/doctor?status=&date=` | doctor | The logged-in doctor's appointments, optionally filtered. |
| PATCH | `/:id/cancel` | patient or doctor (must be a party to it) | Cancels a `pending`/`confirmed` appointment. |
| PATCH | `/:id/status` | doctor | Transitions status: `{ status, notes? }`. Valid transitions: `pending → confirmed/cancelled`, `confirmed → completed/cancelled/no_show`. |

---

## Error shape

```json
{ "error": "Human-readable message" }
```

Validation failures (422) include a `details` array:
```json
{
  "error": "Validation failed",
  "details": [{ "field": "password", "message": "Password must be at least 8 characters" }]
}
```

## Status codes used

| Code | Meaning |
|---|---|
| 200 / 201 | Success |
| 204 | Success, no body (logout) |
| 400 | Referenced resource doesn't exist (bad foreign key) |
| 401 | Missing/invalid/expired token, or bad credentials |
| 403 | Authenticated, but not allowed to do this (wrong role or not the owner) |
| 404 | Resource not found |
| 409 | Conflict (duplicate email, double-booked slot) |
| 422 | Validation failed, or an invalid state transition |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |
