-- =====================================================================
-- Clinic Appointment Booking System — PostgreSQL DDL
-- =====================================================================
-- Run with: psql -U <user> -d <database> -f schema.sql
-- =====================================================================

-- Clean slate (safe to re-run during development)
DROP TABLE IF EXISTS refresh_tokens CASCADE;
DROP TABLE IF EXISTS appointments CASCADE;
DROP TABLE IF EXISTS doctor_availability CASCADE;
DROP TABLE IF EXISTS doctor_profiles CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- ---------------------------------------------------------------------
-- users
-- One table for both roles (patient / doctor). Role-specific detail
-- lives in doctor_profiles. Keeping auth in a single table simplifies
-- login (one lookup by email regardless of role).
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    full_name       VARCHAR(120)  NOT NULL,
    email           VARCHAR(160)  NOT NULL UNIQUE,
    password_hash   VARCHAR(255)  NOT NULL,
    role            VARCHAR(20)   NOT NULL CHECK (role IN ('patient', 'doctor')),
    phone           VARCHAR(30),
    is_active       BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role ON users(role);

-- ---------------------------------------------------------------------
-- doctor_profiles
-- Extra fields that only make sense for a user whose role = 'doctor'.
-- 1-to-1 with users, split out so patient rows never carry NULL
-- doctor columns.
-- ---------------------------------------------------------------------
CREATE TABLE doctor_profiles (
    id                  SERIAL PRIMARY KEY,
    user_id             INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    specialty           VARCHAR(100) NOT NULL,
    bio                 TEXT,
    consultation_fee    NUMERIC(10,2) NOT NULL DEFAULT 0,
    years_experience    SMALLINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_doctor_profiles_specialty ON doctor_profiles(specialty);

-- ---------------------------------------------------------------------
-- doctor_availability
-- Recurring weekly template of when a doctor can be booked.
-- day_of_week: 0 = Sunday ... 6 = Saturday (matches JS Date.getDay()).
-- ---------------------------------------------------------------------
CREATE TABLE doctor_availability (
    id                      SERIAL PRIMARY KEY,
    doctor_id               INTEGER NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    day_of_week             SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time              TIME NOT NULL,
    end_time                TIME NOT NULL,
    slot_duration_minutes   SMALLINT NOT NULL DEFAULT 30,
    CHECK (end_time > start_time),
    UNIQUE (doctor_id, day_of_week, start_time)
);

-- ---------------------------------------------------------------------
-- appointments
-- The core transactional table. A partial unique index below stops a
-- doctor from being double-booked for the same date/time.
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
    id                  SERIAL PRIMARY KEY,
    patient_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id           INTEGER NOT NULL REFERENCES doctor_profiles(id) ON DELETE CASCADE,
    appointment_date    DATE NOT NULL,
    start_time          TIME NOT NULL,
    end_time            TIME NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed', 'no_show')),
    reason              TEXT,
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_time > start_time)
);

CREATE INDEX idx_appointments_patient ON appointments(patient_id);
CREATE INDEX idx_appointments_doctor_date ON appointments(doctor_id, appointment_date);

-- Prevent two active (non-cancelled) appointments occupying the same
-- doctor/date/start_time slot.
CREATE UNIQUE INDEX uq_doctor_slot_active
    ON appointments(doctor_id, appointment_date, start_time)
    WHERE status IN ('pending', 'confirmed');

-- ---------------------------------------------------------------------
-- refresh_tokens
-- Supports JWT refresh-token rotation. We store a hash of the token,
-- never the raw token, mirroring how we never store raw passwords.
-- ---------------------------------------------------------------------
CREATE TABLE refresh_tokens (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      VARCHAR(255) NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

-- ---------------------------------------------------------------------
-- updated_at auto-touch trigger (keeps users/appointments fresh)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_appointments_updated_at
    BEFORE UPDATE ON appointments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
