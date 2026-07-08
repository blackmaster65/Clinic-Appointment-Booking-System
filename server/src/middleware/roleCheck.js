// Authentication (requireAuth) answers "who are you?".
// This answers "are you allowed to do this?". Kept as a separate,
// composable middleware so routes read like a sentence:
//   router.post('/doctors/availability', requireAuth, requireRole('doctor'), handler)
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: this action requires role(s) [${allowedRoles.join(', ')}]`,
      });
    }
    return next();
  };
}

module.exports = { requireRole };
