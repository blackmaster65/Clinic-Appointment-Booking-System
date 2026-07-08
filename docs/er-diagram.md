# Entity–Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| DOCTOR_PROFILES : "has (if role=doctor)"
    USERS ||--o{ APPOINTMENTS : "books as patient"
    USERS ||--o{ REFRESH_TOKENS : "owns"
    DOCTOR_PROFILES ||--o{ DOCTOR_AVAILABILITY : "defines"
    DOCTOR_PROFILES ||--o{ APPOINTMENTS : "receives"

    USERS {
        int id PK
        string full_name
        string email UK
        string password_hash
        string role "patient | doctor"
        string phone
        boolean is_active
        timestamp created_at
    }

    DOCTOR_PROFILES {
        int id PK
        int user_id FK
        string specialty
        text bio
        numeric consultation_fee
        smallint years_experience
    }

    DOCTOR_AVAILABILITY {
        int id PK
        int doctor_id FK
        smallint day_of_week "0-6"
        time start_time
        time end_time
        smallint slot_duration_minutes
    }

    APPOINTMENTS {
        int id PK
        int patient_id FK
        int doctor_id FK
        date appointment_date
        time start_time
        time end_time
        string status "pending|confirmed|cancelled|completed|no_show"
        text reason
        text notes
    }

    REFRESH_TOKENS {
        int id PK
        int user_id FK
        string token_hash
        timestamp expires_at
        boolean revoked
    }
```

## Design notes

- **`users` holds both roles.** Patients and doctors share the same login table (email + password_hash + role) so authentication is a single lookup. Doctor-only fields live in `doctor_profiles` (1-to-1) so patient rows never carry irrelevant NULL columns.
- **`doctor_availability` is a recurring weekly template** (e.g. "Mondays 09:00–13:00, 30-min slots"), not individual bookable slots. Available slots for a given date are computed at request time by subtracting existing `appointments` from the template — this avoids having to pre-generate and maintain thousands of empty slot rows.
- **Double-booking is prevented at the database level**, not just in application code, via a partial unique index on `(doctor_id, appointment_date, start_time)` that only applies to `pending`/`confirmed` rows. A cancelled appointment frees the slot back up automatically.
- **`refresh_tokens` stores a hash, never the raw token** — the same principle as password hashing, so a leaked database doesn't hand out valid sessions.
