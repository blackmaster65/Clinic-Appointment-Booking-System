const { validationResult } = require('express-validator');

/**
 * Drop this in after an array of express-validator check(...) chains.
 * Collects all failures into one clean response instead of the
 * default verbose shape.
 */
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error: 'Validation failed',
      details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  return next();
}

module.exports = { validate };
