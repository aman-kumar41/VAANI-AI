const express = require('express');
const {
  register,
  login,
  logout,
  getMe,
  enrollPhone,
  verifyPhone,
  unlinkPhone
} = require('../controllers/auth.controller');
const { requireAuth, authRateLimiter } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   POST /api/auth/register
 * @desc    Register a new user account with hashed password
 * @access  Public
 */
router.post('/register', authRateLimiter, register);

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate user credentials and return JWT & HttpOnly cookie
 * @access  Public
 */
router.post('/login', authRateLimiter, login);

/**
 * @route   POST /api/auth/logout
 * @desc    Clear session authentication cookie
 * @access  Public
 */
router.post('/logout', logout);

/**
 * @route   GET /api/auth/me
 * @desc    Get currently authenticated user identity
 * @access  Private
 */
router.get('/me', requireAuth, getMe);

/**
 * @route   POST /api/auth/phone/enroll
 * @desc    Initiate OTP challenge to link phone number
 * @access  Private
 */
router.post('/phone/enroll', requireAuth, enrollPhone);

/**
 * @route   POST /api/auth/phone/verify
 * @desc    Verify OTP code and link phone number
 * @access  Private
 */
router.post('/phone/verify', requireAuth, verifyPhone);

/**
 * @route   DELETE /api/auth/phone
 * @desc    Unlink phone number from authenticated user account
 * @access  Private
 */
router.delete('/phone', requireAuth, unlinkPhone);

module.exports = router;
