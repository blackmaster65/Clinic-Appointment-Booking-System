const { query } = require('../config/db');

async function createDoctorProfile({ userId, specialty, bio, consultationFee, yearsExperience }) {
  const result = await query(
    `INSERT INTO doctor_profiles (user_id, specialty, bio, consultation_fee, years_experience)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [userId, specialty, bio || null, consultationFee || 0, yearsExperience || 0]
  );
  return result.rows[0];
}

/** All doctors, joined with their user info, optionally filtered by specialty. */
async function listDoctors({ specialty } = {}) {
  const params = [];
  let where = '';
  if (specialty) {
    params.push(`%${specialty}%`);
    where = `WHERE dp.specialty ILIKE $${params.length}`;
  }
  const result = await query(
    `SELECT dp.id AS doctor_id, u.id AS user_id, u.full_name, u.email, u.phone,
            dp.specialty, dp.bio, dp.consultation_fee, dp.years_experience
     FROM doctor_profiles dp
     JOIN users u ON u.id = dp.user_id
     ${where}
     ORDER BY u.full_name ASC`,
    params
  );
  return result.rows;
}

async function findDoctorByUserId(userId) {
  const result = await query('SELECT * FROM doctor_profiles WHERE user_id = $1', [userId]);
  return result.rows[0] || null;
}

async function findDoctorById(doctorId) {
  const result = await query(
    `SELECT dp.*, u.full_name, u.email, u.phone
     FROM doctor_profiles dp JOIN users u ON u.id = dp.user_id
     WHERE dp.id = $1`,
    [doctorId]
  );
  return result.rows[0] || null;
}

async function setAvailability(doctorId, slots) {
  // Replace-all strategy: wipe the doctor's template and re-insert.
  // Simpler and safer than diffing for a weekly recurring template.
  const client = await require('../config/db').getClient();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM doctor_availability WHERE doctor_id = $1', [doctorId]);
    for (const slot of slots) {
      await client.query(
        `INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
         VALUES ($1, $2, $3, $4, $5)`,
        [doctorId, slot.dayOfWeek, slot.startTime, slot.endTime, slot.slotDurationMinutes || 30]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getAvailability(doctorId) {
  const result = await query(
    'SELECT * FROM doctor_availability WHERE doctor_id = $1 ORDER BY day_of_week, start_time',
    [doctorId]
  );
  return result.rows;
}

module.exports = {
  createDoctorProfile,
  listDoctors,
  findDoctorByUserId,
  findDoctorById,
  setAvailability,
  getAvailability,
};
