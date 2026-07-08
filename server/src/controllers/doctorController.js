const doctorModel = require('../models/doctorModel');
const appointmentModel = require('../models/appointmentModel');

async function listDoctors(req, res, next) {
  try {
    const { specialty } = req.query;
    const doctors = await doctorModel.listDoctors({ specialty });
    return res.json({ doctors });
  } catch (err) {
    return next(err);
  }
}

/** The logged-in doctor's own profile + availability (used by the dashboard). */
async function getMyProfile(req, res, next) {
  try {
    const doctorProfile = await doctorModel.findDoctorByUserId(req.user.id);
    if (!doctorProfile) return res.status(404).json({ error: 'Doctor profile not found for this user.' });
    const availability = await doctorModel.getAvailability(doctorProfile.id);
    return res.json({ doctorProfile, availability });
  } catch (err) {
    return next(err);
  }
}

async function getDoctor(req, res, next) {
  try {
    const doctor = await doctorModel.findDoctorById(req.params.doctorId);
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });
    return res.json({ doctor });
  } catch (err) {
    return next(err);
  }
}

/** The logged-in doctor sets/replaces their weekly availability template. */
async function setAvailability(req, res, next) {
  try {
    const doctorProfile = await doctorModel.findDoctorByUserId(req.user.id);
    if (!doctorProfile) return res.status(404).json({ error: 'Doctor profile not found for this user.' });

    const { slots } = req.body; // [{ dayOfWeek, startTime, endTime, slotDurationMinutes }]
    await doctorModel.setAvailability(doctorProfile.id, slots);
    const updated = await doctorModel.getAvailability(doctorProfile.id);
    return res.status(200).json({ availability: updated });
  } catch (err) {
    return next(err);
  }
}

async function getAvailabilityTemplate(req, res, next) {
  try {
    const availability = await doctorModel.getAvailability(req.params.doctorId);
    return res.json({ availability });
  } catch (err) {
    return next(err);
  }
}

/**
 * Computes actual bookable time slots for a doctor on a given date by
 * expanding the weekly template into concrete slots, then removing
 * ones that already have a pending/confirmed appointment.
 */
async function getAvailableSlots(req, res, next) {
  try {
    const { doctorId } = req.params;
    const { date } = req.query; // YYYY-MM-DD
    if (!date) return res.status(400).json({ error: 'A date query parameter (YYYY-MM-DD) is required.' });

    const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
    const template = await doctorModel.getAvailability(doctorId);
    const dayTemplates = template.filter((t) => t.day_of_week === dayOfWeek);

    if (dayTemplates.length === 0) {
      return res.json({ date, slots: [] });
    }

    const booked = await appointmentModel.bookedSlotsForDoctorOnDate(doctorId, date);
    const bookedSet = new Set(booked.map((b) => b.start_time));

    const slots = [];
    for (const tmpl of dayTemplates) {
      const [startH, startM] = tmpl.start_time.split(':').map(Number);
      const [endH, endM] = tmpl.end_time.split(':').map(Number);
      const durationMin = tmpl.slot_duration_minutes;

      let cursorMin = startH * 60 + startM;
      const endMin = endH * 60 + endM;

      while (cursorMin + durationMin <= endMin) {
        const slotStart = `${String(Math.floor(cursorMin / 60)).padStart(2, '0')}:${String(cursorMin % 60).padStart(2, '0')}:00`;
        const slotEndMin = cursorMin + durationMin;
        const slotEnd = `${String(Math.floor(slotEndMin / 60)).padStart(2, '0')}:${String(slotEndMin % 60).padStart(2, '0')}:00`;

        if (!bookedSet.has(slotStart)) {
          slots.push({ startTime: slotStart, endTime: slotEnd });
        }
        cursorMin += durationMin;
      }
    }

    return res.json({ date, slots });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listDoctors,
  getMyProfile,
  getDoctor,
  setAvailability,
  getAvailabilityTemplate,
  getAvailableSlots,
};
