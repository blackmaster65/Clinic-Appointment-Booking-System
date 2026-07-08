const { query } = require('../config/db');

async function createAppointment({ patientId, doctorId, appointmentDate, startTime, endTime, reason }) {
  // The partial unique index (doctor_id, appointment_date, start_time)
  // in schema.sql is the real double-booking guard; this INSERT will
  // throw a 23505 error if the slot is already taken, which the
  // controller translates into a friendly 409 response.
  const result = await query(
    `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, reason, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'pending')
     RETURNING *`,
    [patientId, doctorId, appointmentDate, startTime, endTime, reason || null]
  );
  return result.rows[0];
}

async function findById(id) {
  const result = await query('SELECT * FROM appointments WHERE id = $1', [id]);
  return result.rows[0] || null;
}

async function listForPatient(patientId) {
  const result = await query(
    `SELECT a.*, u.full_name AS doctor_name, dp.specialty
     FROM appointments a
     JOIN doctor_profiles dp ON dp.id = a.doctor_id
     JOIN users u ON u.id = dp.user_id
     WHERE a.patient_id = $1
     ORDER BY a.appointment_date DESC, a.start_time DESC`,
    [patientId]
  );
  return result.rows;
}

async function listForDoctor(doctorId, { status, date } = {}) {
  const conditions = ['a.doctor_id = $1'];
  const params = [doctorId];
  if (status) {
    params.push(status);
    conditions.push(`a.status = $${params.length}`);
  }
  if (date) {
    params.push(date);
    conditions.push(`a.appointment_date = $${params.length}`);
  }
  const result = await query(
    `SELECT a.*, u.full_name AS patient_name, u.phone AS patient_phone
     FROM appointments a
     JOIN users u ON u.id = a.patient_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY a.appointment_date ASC, a.start_time ASC`,
    params
  );
  return result.rows;
}

async function bookedSlotsForDoctorOnDate(doctorId, date) {
  const result = await query(
    `SELECT start_time, end_time FROM appointments
     WHERE doctor_id = $1 AND appointment_date = $2 AND status IN ('pending', 'confirmed')`,
    [doctorId, date]
  );
  return result.rows;
}

async function updateStatus(id, status, notes) {
  const result = await query(
    `UPDATE appointments SET status = $2, notes = COALESCE($3, notes) WHERE id = $1 RETURNING *`,
    [id, status, notes || null]
  );
  return result.rows[0] || null;
}

module.exports = {
  createAppointment,
  findById,
  listForPatient,
  listForDoctor,
  bookedSlotsForDoctorOnDate,
  updateStatus,
};
