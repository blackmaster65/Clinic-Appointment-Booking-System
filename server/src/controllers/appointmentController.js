const appointmentModel = require('../models/appointmentModel');
const doctorModel = require('../models/doctorModel');
const logger = require('../config/logger');

/** Patient books a new appointment. */
async function bookAppointment(req, res, next) {
  try {
    const { doctorId, appointmentDate, startTime, endTime, reason } = req.body;

    const doctor = await doctorModel.findDoctorById(doctorId);
    if (!doctor) return res.status(404).json({ error: 'Doctor not found.' });

    // Basic sanity: can't book a slot in the past.
    const slotDateTime = new Date(`${appointmentDate}T${startTime}`);
    if (slotDateTime.getTime() < Date.now()) {
      return res.status(422).json({ error: 'Cannot book an appointment in the past.' });
    }

    const appointment = await appointmentModel.createAppointment({
      patientId: req.user.id,
      doctorId,
      appointmentDate,
      startTime,
      endTime,
      reason,
    });

    logger.info(`Appointment #${appointment.id} booked by patient ${req.user.id} with doctor ${doctorId}`);
    return res.status(201).json({ appointment });
  } catch (err) {
    // Unique violation from our partial index = slot just got taken.
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That time slot was just booked by someone else. Please pick another.' });
    }
    return next(err);
  }
}

/** Patient views their own appointment history. */
async function myAppointments(req, res, next) {
  try {
    const appointments = await appointmentModel.listForPatient(req.user.id);
    return res.json({ appointments });
  } catch (err) {
    return next(err);
  }
}

/** Doctor views appointments booked with them, optionally filtered. */
async function doctorAppointments(req, res, next) {
  try {
    const doctorProfile = await doctorModel.findDoctorByUserId(req.user.id);
    if (!doctorProfile) return res.status(404).json({ error: 'Doctor profile not found for this user.' });

    const { status, date } = req.query;
    const appointments = await appointmentModel.listForDoctor(doctorProfile.id, { status, date });
    return res.json({ appointments });
  } catch (err) {
    return next(err);
  }
}

/**
 * Shared authorization check: a patient may only touch their own
 * appointments, a doctor only ones booked with them.
 */
async function assertCanModify(appointment, user) {
  if (!appointment) return { ok: false, status: 404, error: 'Appointment not found.' };

  if (user.role === 'patient' && appointment.patient_id !== user.id) {
    return { ok: false, status: 403, error: 'You can only manage your own appointments.' };
  }
  if (user.role === 'doctor') {
    const doctorProfile = await doctorModel.findDoctorByUserId(user.id);
    if (!doctorProfile || doctorProfile.id !== appointment.doctor_id) {
      return { ok: false, status: 403, error: 'You can only manage appointments booked with you.' };
    }
  }
  return { ok: true };
}

/** Patient cancels their own pending/confirmed appointment. */
async function cancelAppointment(req, res, next) {
  try {
    const appointment = await appointmentModel.findById(req.params.id);
    const check = await assertCanModify(appointment, req.user);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    if (!['pending', 'confirmed'].includes(appointment.status)) {
      return res.status(422).json({ error: `Cannot cancel an appointment that is already ${appointment.status}.` });
    }

    const updated = await appointmentModel.updateStatus(appointment.id, 'cancelled');
    return res.json({ appointment: updated });
  } catch (err) {
    return next(err);
  }
}

/** Doctor confirms, completes, or marks a no-show for an appointment. */
async function updateAppointmentStatus(req, res, next) {
  try {
    const { status, notes } = req.body;
    const appointment = await appointmentModel.findById(req.params.id);
    const check = await assertCanModify(appointment, req.user);
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    if (req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Only the attending doctor can update appointment status.' });
    }

    const allowedTransitions = {
      pending: ['confirmed', 'cancelled'],
      confirmed: ['completed', 'cancelled', 'no_show'],
    };
    const allowedNext = allowedTransitions[appointment.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(422).json({
        error: `Cannot move an appointment from '${appointment.status}' to '${status}'.`,
      });
    }

    const updated = await appointmentModel.updateStatus(appointment.id, status, notes);
    return res.json({ appointment: updated });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  bookAppointment,
  myAppointments,
  doctorAppointments,
  cancelAppointment,
  updateAppointmentStatus,
};
