const { AuthService, AuthError } = require('../services/auth.service');
const { PhoneVerificationService, PhoneVerificationError } = require('../services/phoneVerification.service');
const config = require('../config/env');

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
};

/**
 * Handle POST /api/auth/register
 */
const register = (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const { user, token } = AuthService.register({ name, email, password });

    res.cookie('vaani_token', token, COOKIE_OPTIONS);

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      data: {
        user,
        token
      }
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * Handle POST /api/auth/login
 */
const login = (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { user, token } = AuthService.login({ email, password });

    res.cookie('vaani_token', token, COOKIE_OPTIONS);

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully',
      data: {
        user,
        token
      }
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * Handle POST /api/auth/logout
 */
const logout = (_req, res) => {
  res.clearCookie('vaani_token', {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax'
  });

  return res.status(200).json({
    success: true,
    message: 'Logged out successfully'
  });
};

/**
 * Handle GET /api/auth/me
 */
const getMe = (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      user: req.user
    }
  });
};

/**
 * Handle POST /api/auth/phone/enroll
 * Request OTP challenge to link phone number
 */
const enrollPhone = async (req, res, next) => {
  try {
    const { phoneNumber } = req.body;
    const result = await PhoneVerificationService.createChallenge({
      phoneNumber,
      userId: req.user.id
    });

    return res.status(200).json({
      success: true,
      message: 'Verification code sent successfully',
      data: result
    });
  } catch (err) {
    if (err instanceof PhoneVerificationError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * Handle POST /api/auth/phone/verify
 * Submit 6-digit OTP code to verify and link phone number
 */
const verifyPhone = (req, res, next) => {
  try {
    const { phoneNumber, otp } = req.body;
    const result = PhoneVerificationService.verifyOtp({
      phoneNumber,
      otp,
      userId: req.user.id
    });

    return res.status(200).json({
      success: true,
      message: 'Phone number verified and linked successfully',
      data: result
    });
  } catch (err) {
    if (err instanceof PhoneVerificationError) {
      return res.status(err.statusCode).json({
        success: false,
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
};

/**
 * Handle DELETE /api/auth/phone
 * Unlink phone number from authenticated user account
 */
const unlinkPhone = (req, res, next) => {
  try {
    PhoneVerificationService.unlinkPhone(req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Phone number unlinked successfully'
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  login,
  logout,
  getMe,
  enrollPhone,
  verifyPhone,
  unlinkPhone
};
