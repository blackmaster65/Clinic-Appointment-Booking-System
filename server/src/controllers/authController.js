const userModel = require('../models/userModel');
const doctorModel = require('../models/doctorModel');
const tokenModel = require('../models/tokenModel');
const { hashPassword, comparePassword } = require('../utils/hash');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/jwt');
const logger = require('../config/logger');

function refreshExpiryDate() {
  // Mirrors JWT_REFRESH_EXPIRES_IN so the DB row and the token expire
  // together. Kept simple (days) rather than parsing the env string.
  const days = 7;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function issueTokenPair(user, res) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  await tokenModel.storeRefreshToken(user.id, hashToken(refreshToken), refreshExpiryDate());

  // Refresh token goes in an httpOnly cookie so client-side JS never
  // touches it (mitigates XSS token theft). Access token goes in the
  // JSON body — the SPA keeps it in memory and attaches it as a
  // Bearer header.
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });

  return accessToken;
}

async function register(req, res, next) {
  try {
    const { fullName, email, password, role, phone, specialty, bio, consultationFee, yearsExperience } = req.body;

    const existing = await userModel.findByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await hashPassword(password);
    const user = await userModel.createUser({ fullName, email, passwordHash, role, phone });

    if (role === 'doctor') {
      if (!specialty) {
        return res.status(422).json({ error: 'specialty is required when registering as a doctor.' });
      }
      await doctorModel.createDoctorProfile({
        userId: user.id,
        specialty,
        bio,
        consultationFee,
        yearsExperience,
      });
    }

    logger.info(`New ${role} registered: ${email}`);

    const accessToken = await issueTokenPair(user, res);
    return res.status(201).json({ user, accessToken });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await userModel.findByEmail(email);

    // Deliberately identical error for "no such user" and "wrong
    // password" — don't leak which part was wrong to an attacker.
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const passwordMatches = await comparePassword(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const accessToken = await issueTokenPair(user, res);
    const { password_hash, ...safeUser } = user;
    logger.info(`Login: ${email}`);
    return res.json({ user: safeUser, accessToken });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) {
      return res.status(401).json({ error: 'No refresh token provided.' });
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch (err) {
      return res.status(401).json({ error: 'Refresh token invalid or expired.' });
    }

    const stored = await tokenModel.findValidToken(hashToken(token));
    if (!stored) {
      return res.status(401).json({ error: 'Refresh token has been revoked or reused.' });
    }

    // Rotation: burn the old token, issue a brand new pair. If a
    // stolen token is ever replayed after rotation, the mismatch would
    // show up here (findValidToken would fail on the next attempt).
    await tokenModel.revokeToken(hashToken(token));

    const user = await userModel.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User no longer exists.' });
    }

    const accessToken = await issueTokenPair({ id: user.id, role: user.role, email: user.email }, res);
    return res.json({ accessToken });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const token = req.cookies?.refreshToken;
    if (token) {
      await tokenModel.revokeToken(hashToken(token));
    }
    res.clearCookie('refreshToken', { path: '/api/auth' });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await userModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, login, refresh, logout, me };
