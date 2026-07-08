const express = require('express');
const { body, param, query: queryValidator } = require('express-validator');
const doctorController = require('../controllers/doctorController');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/roleCheck');
const { validate } = require('../middleware/validate');

const router = express.Router();

// Public: anyone (even logged out) can browse doctors — matches how a
// real clinic site lets you see who's available before you sign up.
router.get('/', doctorController.listDoctors);

// NOTE: /me must be declared before /:doctorId, otherwise Express
// would try to match "me" against the :doctorId param (and fail the
// isInt validation) instead of reaching this handler.
router.get('/me', requireAuth, requireRole('doctor'), doctorController.getMyProfile);

router.get('/:doctorId', param('doctorId').isInt(), validate, doctorController.getDoctor);
router.get(
  '/:doctorId/availability',
  param('doctorId').isInt(),
  validate,
  doctorController.getAvailabilityTemplate
);
router.get(
  '/:doctorId/slots',
  param('doctorId').isInt(),
  queryValidator('date').isISO8601(),
  validate,
  doctorController.getAvailableSlots
);

// Doctor-only: manage your own weekly availability template.
router.put(
  '/me/availability',
  requireAuth,
  requireRole('doctor'),
  body('slots').isArray({ min: 0 }),
  body('slots.*.dayOfWeek').isInt({ min: 0, max: 6 }),
  body('slots.*.startTime').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  body('slots.*.endTime').matches(/^\d{2}:\d{2}(:\d{2})?$/),
  validate,
  doctorController.setAvailability
);

module.exports = router;
