const express = require('express');
const validateTwilioSignature = require('../middleware/validateTwilioSignature');
const { requireAuth } = require('../middleware/auth');
const {
  handleIncomingCall,
  handleSelectLanguage,
  handleProcessSpeech,
  handleConfirmAction,
  handleVerifyStart,
  handleVerifyPhone,
  handleVerifyOtp,
  handleStatusCallback,
  handleSimulateCall,
  handleSimulateInteract,
  handleSimulateHangup,
  handleOutboundInitiate
} = require('../controllers/telephony.controller');

const router = express.Router();

/**
 * Authenticated Virtual Phone Simulator Endpoints (Feature 1)
 *
 * Protected by JWT authentication. These endpoints allow developers, judges,
 * and users to test AI Phone Call Agent functionality live in the browser
 * without requiring real Twilio carrier numbers or public webhook tunnels.
 */
router.post('/simulate/call', requireAuth, handleSimulateCall);
router.post('/simulate/interact', requireAuth, handleSimulateInteract);
router.post('/simulate/hangup', requireAuth, handleSimulateHangup);
router.post('/outbound/initiate', requireAuth, handleOutboundInitiate);

/**
 * Telephony Webhook Router (Phases 9.1, 9.2 & 9.3)
 *
 * All incoming webhook endpoints below strictly enforce Twilio request
 * signature verification before invoking any handler.
 */
router.use(validateTwilioSignature);

/**
 * @route   POST /api/telephony/incoming
 * @desc    Initial incoming call webhook handler (TwiML VoiceResponse)
 */
router.post('/incoming', handleIncomingCall);

/**
 * @route   POST /api/telephony/select-language
 * @desc    Processes caller language selection (en | hi | gu)
 */
router.post('/select-language', handleSelectLanguage);

/**
 * @route   POST /api/telephony/process-speech
 * @desc    Captures recognized speech transcript and processes with AI Task Assistant
 */
router.post('/process-speech', handleProcessSpeech);

/**
 * @route   POST /api/telephony/confirm-action
 * @desc    Processes explicit confirmation (Yes / No) before task mutations
 */
router.post('/confirm-action', handleConfirmAction);

/**
 * @route   POST /api/telephony/verify/start
 * @desc    Prompts caller to enter registered phone number
 */
router.post('/verify/start', handleVerifyStart);

/**
 * @route   POST /api/telephony/verify/phone
 * @desc    Receives phone number digits and prompts for 6-digit OTP
 */
router.post('/verify/phone', handleVerifyPhone);

/**
 * @route   POST /api/telephony/verify/otp
 * @desc    Receives OTP digits and validates session identity
 */
router.post('/verify/otp', handleVerifyOtp);

/**
 * @route   POST /api/telephony/status-callback
 * @desc    Handles Twilio terminal call status callbacks to clean up call sessions
 */
router.post('/status-callback', handleStatusCallback);

/**
 * @route   POST /api/telephony/webhook
 * @desc    Phase 9.1 foundation endpoint
 */
router.post('/webhook', (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Twilio webhook signature verified successfully'
  });
});

module.exports = router;
