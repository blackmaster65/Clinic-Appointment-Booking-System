const express = require('express');
const { body, param } = require('express-validator');
const appointmentController = require('../controllers/appointmentController');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roleCheck');
const { validate } = require('../middleware/validate');

const router = express.Router();

router.use(requireAuth); // every appointment route requires a logged-in user

router.post(
  '/',
  requireRole('patient'),
  body('doctorId').isInt(),
  body('appointmentDate').isISO8601(),
  body('startTime').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('endTime').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('reason').optional().isString().isLength({ max: 500 }),
  validate,
  appointmentController.bookAppointment
);

router.get('/mine', requireRole('patient'), appointmentController.myAppointments);
router.get('/doctor', requireRole('doctor'), appointmentController.doctorAppointments);

router.patch(
  '/:id/cancel',
  param('id').isInt(),
  validate,
  appointmentController.cancelAppointment
);

router.patch(
  '/:id/status',
  requireRole('doctor'),
  param('id').isInt(),
  body('status').isIn(['confirmed', 'cancelled', 'completed', 'no_show']),
  body('notes').optional().isString().isLength({ max: 2000 }),
  validate,
  appointmentController.updateAppointmentStatus
);

module.exports = router;
