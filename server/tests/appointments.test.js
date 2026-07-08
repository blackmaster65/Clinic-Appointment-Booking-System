const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/config/db');

afterAll(async () => {
  await pool.end();
});

describe('Appointments', () => {
  let patientToken;
  let doctorToken;
  let doctorId;
  let bookedAppointmentId;

  const stamp = Date.now();
  const patient = { fullName: 'Booking Patient', email: `booker.${stamp}@test.local`, password: 'Passw0rd1', role: 'patient' };
  const doctor = {
    fullName: 'Dr. Test Doctor',
    email: `doctor.${stamp}@test.local`,
    password: 'Passw0rd1',
    role: 'doctor',
    specialty: 'Testing Medicine',
  };

  // A slot 8 days out, guaranteed to still be "the future" whenever
  // the suite runs, and a fixed weekday so the availability template
  // below reliably covers it.
  function futureMonday() {
    const d = new Date();
    d.setDate(d.getDate() + 8);
    while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const targetDate = futureMonday();

  beforeAll(async () => {
    const patientRes = await request(app).post('/api/auth/register').send(patient);
    patientToken = patientRes.body.accessToken;

    const doctorRes = await request(app).post('/api/auth/register').send(doctor);
    doctorToken = doctorRes.body.accessToken;

    const meRes = await request(app).get('/api/doctors/me').set('Authorization', `Bearer ${doctorToken}`);
    doctorId = meRes.body.doctorProfile.id;

    // Give the doctor Monday 09:00-12:00 availability.
    await request(app)
      .put('/api/doctors/me/availability')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ slots: [{ dayOfWeek: 1, startTime: '09:00:00', endTime: '12:00:00', slotDurationMinutes: 30 }] });
  });

  test('computes open slots from the availability template', async () => {
    const res = await request(app)
      .get(`/api/doctors/${doctorId}/slots`)
      .query({ date: targetDate });

    expect(res.status).toBe(200);
    expect(res.body.slots.length).toBe(6); // 3 hours / 30 min
    expect(res.body.slots[0]).toEqual({ startTime: '09:00:00', endTime: '09:30:00' });
  });

  test('a patient cannot set doctor availability (403)', async () => {
    const res = await request(app)
      .put('/api/doctors/me/availability')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ slots: [] });

    expect(res.status).toBe(403);
  });

  test('patient books an open slot', async () => {
    const res = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        appointmentDate: targetDate,
        startTime: '09:00:00',
        endTime: '09:30:00',
        reason: 'Routine check',
      });

    expect(res.status).toBe(201);
    expect(res.body.appointment.status).toBe('pending');
    bookedAppointmentId = res.body.appointment.id;
  });

  test('booking the same slot again is rejected as a conflict (409)', async () => {
    const res = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ doctorId, appointmentDate: targetDate, startTime: '09:00:00', endTime: '09:30:00' });

    expect(res.status).toBe(409);
  });

  test('the booked slot no longer appears as available', async () => {
    const res = await request(app).get(`/api/doctors/${doctorId}/slots`).query({ date: targetDate });
    const taken = res.body.slots.find((s) => s.startTime === '09:00:00');
    expect(taken).toBeUndefined();
  });

  test('a different patient cannot cancel someone else\'s appointment (403)', async () => {
    const otherRes = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Other Patient', email: `other.${stamp}@test.local`, password: 'Passw0rd1', role: 'patient' });

    const res = await request(app)
      .patch(`/api/appointments/${bookedAppointmentId}/cancel`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`);

    expect(res.status).toBe(403);
  });

  test('the doctor can confirm the appointment', async () => {
    const res = await request(app)
      .patch(`/api/appointments/${bookedAppointmentId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'confirmed' });

    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('confirmed');
  });

  test('a patient cannot confirm their own appointment (only a doctor can)', async () => {
    const res = await request(app)
      .patch(`/api/appointments/${bookedAppointmentId}/status`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ status: 'completed' });

    expect(res.status).toBe(403);
  });

  test('an invalid status transition is rejected', async () => {
    // confirmed -> pending is not an allowed transition
    const res = await request(app)
      .patch(`/api/appointments/${bookedAppointmentId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'pending' });

    expect(res.status).toBe(422);
  });

  test('the patient can cancel their own confirmed appointment', async () => {
    const res = await request(app)
      .patch(`/api/appointments/${bookedAppointmentId}/cancel`)
      .set('Authorization', `Bearer ${patientToken}`);

    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('cancelled');
  });

  test('cancelling frees the slot back up', async () => {
    const res = await request(app).get(`/api/doctors/${doctorId}/slots`).query({ date: targetDate });
    const freed = res.body.slots.find((s) => s.startTime === '09:00:00');
    expect(freed).toBeDefined();
  });
});
