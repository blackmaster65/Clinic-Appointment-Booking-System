const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/config/db');

afterAll(async () => {
  await pool.end();
});

describe('Auth', () => {
  const patientPayload = {
    fullName: 'Test Patient',
    email: `patient.${Date.now()}@test.local`,
    password: 'Passw0rd1',
    role: 'patient',
  };

  test('rejects registration with a weak password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...patientPayload, email: `weak.${Date.now()}@test.local`, password: '123' });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('Validation failed');
  });

  test('registers a new patient and returns an access token', async () => {
    const res = await request(app).post('/api/auth/register').send(patientPayload);

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.email).toBe(patientPayload.email);
    // Never leak the password hash to the client.
    expect(res.body.user.password_hash).toBeUndefined();
  });

  test('rejects a duplicate email on registration', async () => {
    const res = await request(app).post('/api/auth/register').send(patientPayload);
    expect(res.status).toBe(409);
  });

  test('logs in with correct credentials and rejects wrong ones identically', async () => {
    const good = await request(app)
      .post('/api/auth/login')
      .send({ email: patientPayload.email, password: patientPayload.password });
    expect(good.status).toBe(200);
    expect(good.body.accessToken).toBeDefined();

    const badPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: patientPayload.email, password: 'wrongpassword1' });
    const badEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@test.local', password: 'whatever1' });

    expect(badPassword.status).toBe(401);
    expect(badEmail.status).toBe(401);
    // Same message either way — don't leak which part was wrong.
    expect(badPassword.body.error).toBe(badEmail.body.error);
  });

  test('rejects /me without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  test('accepts /me with a valid token', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: patientPayload.email, password: patientPayload.password });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(patientPayload.email);
  });
});
