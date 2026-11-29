const config = require('../config/env');
const telephonySessionService = require('../services/telephonySession.service');
const { telephonyService, PROMPTS } = require('../services/telephony.service');
const { AiTaskAssistantService, AiTaskAssistantError } = require('../services/aiTaskAssistant.service');
const { AiUsageService } = require('../services/aiUsage.service');
const { PhoneVerificationService, PhoneVerificationError } = require('../services/phoneVerification.service');
const telephonySimulatorService = require('../services/telephonySimulator.service');

/**
 * Telephony Webhook Controller (Phase 9.2)
 * Handles incoming phone calls, language selection, speech processing, and identity-guarded task assistant actions.
 */

/**
 * 1. POST /api/telephony/incoming
 * Initial webhook triggered by Twilio when an inbound phone call lands
 */
const handleIncomingCall = (req, res) => {
  const { CallSid, From, SequenceNumber } = req.body;

  if (!CallSid || typeof CallSid !== 'string' || !CallSid.trim()) {
    return res.status(400).send('Missing CallSid');
  }

  // Idempotency guard: ignore duplicate incoming events
  if (SequenceNumber && telephonySessionService.isDuplicateSequence(CallSid, SequenceNumber)) {
    const session = telephonySessionService.getSession(CallSid);
    const lang = session?.language || 'en';
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: null,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  // Initialize call session (isVerified starts strictly as FALSE)
  telephonySessionService.getOrCreateSession({
    callSid: CallSid,
    callerPhone: From
  });

  // Greet caller and present multilingual selection prompt (Speech & DTMF)
  const xml = telephonyService.buildLanguageSelectionResponse(config.twilio.webhookBaseUrl);
  return res.type('text/xml').send(xml);
};

/**
 * 2. POST /api/telephony/select-language
 * Processes DTMF keypress or spoken language choice
 */
const handleSelectLanguage = (req, res) => {
  const { CallSid, Digits, SpeechResult, SequenceNumber } = req.body;

  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid) ||
    telephonySessionService.getOrCreateSession({ callSid: CallSid });

  // Idempotency check
  if (SequenceNumber && telephonySessionService.isDuplicateSequence(CallSid, SequenceNumber)) {
    const lang = session.language || 'en';
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: null,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  const selectedLang = telephonyService.parseLanguageSelection(Digits, SpeechResult);

  if (!selectedLang) {
    // Unrecognized input: prompt again politely
    const currentLang = session.language || 'en';
    const retryMsg = PROMPTS.unrecognizedSelection[currentLang] || PROMPTS.unrecognizedSelection.en;
    const response = new (require('twilio').twiml.VoiceResponse)();

    const gather = response.gather({
      input: 'speech dtmf',
      numDigits: 1,
      timeout: 5,
      action: `${config.twilio.webhookBaseUrl}/api/telephony/select-language`,
      method: 'POST'
    });
    telephonyService.sayInVoice(gather, retryMsg, currentLang);
    telephonyService.sayInVoice(response, PROMPTS.silenceGoodbye[currentLang] || PROMPTS.silenceGoodbye.en, currentLang);
    response.hangup();

    return res.type('text/xml').send(response.toString());
  }

  // Language identified and persisted for this call session
  telephonySessionService.setLanguage(CallSid, selectedLang);
  telephonySessionService.resetSilence(CallSid);

  // Prompt what the caller needs in their selected language
  const promptText = PROMPTS.languageSelected[selectedLang] || PROMPTS.languageSelected.en;
  const xml = telephonyService.buildActiveTurnResponse({
    language: selectedLang,
    spokenMessage: promptText,
    baseUrl: config.twilio.webhookBaseUrl
  });

  return res.type('text/xml').send(xml);
};

/**
 * 3. POST /api/telephony/process-speech
 * Captures user speech, runs AI Task Assistant intent analysis, and handles identity protection
 */
const handleProcessSpeech = async (req, res) => {
  const { CallSid, SpeechResult, SequenceNumber } = req.body;
  const isSilenceParam = req.query.silence === '1' || req.body.silence === '1';

  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid) ||
    telephonySessionService.getOrCreateSession({ callSid: CallSid });
  const lang = session.language || 'en';

  // Idempotency check
  if (SequenceNumber && telephonySessionService.isDuplicateSequence(CallSid, SequenceNumber)) {
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: null,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  // 1. Handle Silence / No Speech Detected
  const cleanTranscript = (SpeechResult || '').trim();
  if (isSilenceParam || !cleanTranscript) {
    const silenceCount = telephonySessionService.incrementSilence(CallSid);
    if (silenceCount >= 2) {
      telephonySessionService.endSession(CallSid);
      const xml = telephonyService.buildSilenceResponse({
        language: lang,
        isFinal: true,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }

    const xml = telephonyService.buildSilenceResponse({
      language: lang,
      isFinal: false,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  // 2. Reset silence counter upon receiving valid speech
  telephonySessionService.resetSilence(CallSid);

  // 3. Check for polite goodbye / hangup phrase
  const lower = cleanTranscript.toLowerCase();
  if (
    lower === 'goodbye' ||
    lower === 'bye' ||
    lower === 'bye bye' ||
    lower === 'अलविदा' ||
    lower === 'आવજો'
  ) {
    telephonySessionService.endSession(CallSid);
    const xml = telephonyService.buildGoodbyeResponse(lang);
    return res.type('text/xml').send(xml);
  }

  // 3b. Check for explicit verification request
  const digits = req.body.Digits ? String(req.body.Digits).trim() : '';
  if (
    digits === '9' ||
    lower.includes('verify') ||
    lower.includes('login') ||
    lower.includes('link') ||
    lower.includes('सत्यापित') ||
    lower.includes('खाता') ||
    lower.includes('વેરિફાય') ||
    lower.includes('ચકાસો')
  ) {
    const xml = telephonyService.buildEnterPhoneResponse(lang, config.twilio.webhookBaseUrl);
    return res.type('text/xml').send(xml);
  }

  // 4. AI Processing with Strict Identity Protection
  const startTime = Date.now();
  try {
    // If caller is NOT verified (default):
    // Parse intent using AI Task Assistant intent analyzer
    // If intent is GENERAL_CONVERSATION -> answer normally
    // If intent is private task CRUD (LIST_TASKS, CREATE_TASK, UPDATE_TASK, DELETE_TASK, TASK_SUMMARY)
    // -> Fail-closed policy: inform caller that personal task access requires verified authentication

    if (!session.isVerified) {
      // Parse structured intent
      let parsedIntent;
      try {
        parsedIntent = await AiTaskAssistantService.parseUserIntentWithGemini({
          message: cleanTranscript,
          language: lang,
          userTasksSummary: 'No verified tasks accessible for unverified telephone caller.'
        });

        // Record telemetry (source: 'phone_call')
        try {
          AiUsageService.recordUsage({
            userId: null,
            model: config.gemini.model,
            source: 'phone_call',
            status: 'success',
            durationMs: Date.now() - startTime
          });
        } catch { /* safe ignore */ }
      } catch (aiErr) {
        if (aiErr.code === 'QUOTA_EXCEEDED' || aiErr.statusCode === 429) {
          const xml = telephonyService.buildQuotaExhaustedResponse(lang);
          return res.type('text/xml').send(xml);
        }
        throw aiErr;
      }

      // Check intent classification
      if (parsedIntent && parsedIntent.intent === 'GENERAL_CONVERSATION') {
        const spoken = parsedIntent.spokenMessage || 'How can I assist you today?';
        const xml = telephonyService.buildActiveTurnResponse({
          language: lang,
          spokenMessage: spoken,
          baseUrl: config.twilio.webhookBaseUrl
        });
        return res.type('text/xml').send(xml);
      }

      // Intent was an attempt to read, create, update, or delete private user tasks without verified identity
      const denialPolicy = PROMPTS.unverifiedAccountPolicy[lang] || PROMPTS.unverifiedAccountPolicy.en;
      const verifyOffer = PROMPTS.verifyPromptOffer[lang] || PROMPTS.verifyPromptOffer.en;
      const denialMessage = `${denialPolicy} ${verifyOffer}`;
      const xml = telephonyService.buildActiveTurnResponse({
        language: lang,
        spokenMessage: denialMessage,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }

    // Caller IS Verified: execute task assistant command with verified user ID
    // CRITICAL: userId is strictly retrieved from verified session state, NEVER from req.body
    const verifiedUserId = session.verifiedUserId;
    const taskResult = await AiTaskAssistantService.processTaskCommand({
      userId: verifiedUserId,
      message: cleanTranscript,
      language: lang
    });

    // Record telemetry (source: 'phone_call')
    try {
      AiUsageService.recordUsage({
        userId: verifiedUserId,
        model: config.gemini.model,
        source: 'phone_call',
        status: 'success',
        durationMs: Date.now() - startTime
      });
    } catch { /* safe ignore */ }

    // If task operation requires explicit confirmation (CREATE, UPDATE, DELETE)
    if (taskResult.requiresConfirmation && taskResult.preview) {
      telephonySessionService.setPendingAction(CallSid, {
        actionId: taskResult.actionId,
        actionType: taskResult.actionType,
        preview: taskResult.preview,
        spokenMessage: taskResult.spokenMessage
      });

      const xml = telephonyService.buildConfirmationResponse({
        language: lang,
        previewMessage: taskResult.spokenMessage,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }

    // Read-only intent or conversational reply: speak reply and gather next turn
    const spoken = taskResult.spokenMessage || 'Task command completed.';
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: spoken,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);

  } catch (err) {
    const durationMs = Date.now() - startTime;
    // Log error telemetry safely
    try {
      AiUsageService.recordUsage({
        userId: session.verifiedUserId || null,
        model: config.gemini.model,
        source: 'phone_call',
        status: 'error',
        errorCode: err.code || 'AI_PROVIDER_ERROR',
        errorMessage: err.message,
        durationMs
      });
    } catch { /* safe ignore */ }

    // Handle Gemini Quota Limit (429) gracefully during call
    if (err.code === 'QUOTA_EXCEEDED' || err.statusCode === 429) {
      const xml = telephonyService.buildQuotaExhaustedResponse(lang);
      return res.type('text/xml').send(xml);
    }

    // General AI fallback
    const fallbackMessage = {
      en: 'I encountered an error processing your request. Please try again.',
      hi: 'आपके अनुरोध को संसाधित करने में त्रुटि हुई। कृपया पुनः प्रयास करें।',
      gu: 'તમારી વિનંતી પર પ્રક્રિયા કરવામાં ભૂલ આવી. કૃપા કરીને ફરી પ્રયાસ કરો.'
    };
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: fallbackMessage[lang] || fallbackMessage.en,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }
};

/**
 * 4. POST /api/telephony/confirm-action
 * Captures explicit confirmation (Yes / No) before executing task modifications
 */
const handleConfirmAction = async (req, res) => {
  const { CallSid, Digits, SpeechResult } = req.body;

  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid);
  if (!session || !session.pendingAction) {
    const lang = session?.language || 'en';
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: 'No pending action was found. What would you like to do?',
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  const lang = session.language || 'en';
  const confirmation = telephonyService.parseConfirmation(Digits, SpeechResult);

  if (confirmation === null) {
    // Ambiguous confirmation: ask again
    const xml = telephonyService.buildConfirmationResponse({
      language: lang,
      previewMessage: session.pendingAction.spokenMessage,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }

  const pendingActionId = session.pendingAction.actionId;
  const verifiedUserId = session.verifiedUserId;

  try {
    const confirmResult = await AiTaskAssistantService.confirmTaskAction({
      actionId: pendingActionId,
      confirmed: confirmation,
      userId: verifiedUserId
    });

    // Clear pending action from session
    telephonySessionService.clearPendingAction(CallSid);

    const spokenMsg = confirmResult.spokenMessage || (confirmation ? 'Action completed.' : 'Action cancelled.');
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: spokenMsg,
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);

  } catch (err) {
    telephonySessionService.clearPendingAction(CallSid);
    const xml = telephonyService.buildActiveTurnResponse({
      language: lang,
      spokenMessage: 'Failed to process confirmation. What else can I do for you?',
      baseUrl: config.twilio.webhookBaseUrl
    });
    return res.type('text/xml').send(xml);
  }
};

/**
 * 5. POST /api/telephony/verify/start
 * Prompts caller to enter their 10-digit registered phone number
 */
const handleVerifyStart = (req, res) => {
  const { CallSid } = req.body;
  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid) ||
    telephonySessionService.getOrCreateSession({ callSid: CallSid });
  const lang = session.language || 'en';

  const xml = telephonyService.buildEnterPhoneResponse(lang, config.twilio.webhookBaseUrl);
  return res.type('text/xml').send(xml);
};

/**
 * 6. POST /api/telephony/verify/phone
 * Receives entered phone number DTMF digits, standardizes to E.164,
 * checks if account is linked, dispatches OTP challenge, and prompts for OTP digits.
 */
const handleVerifyPhone = async (req, res) => {
  const { CallSid, Digits } = req.body;
  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid) ||
    telephonySessionService.getOrCreateSession({ callSid: CallSid });
  const lang = session.language || 'en';

  const phoneDigits = (Digits || '').trim();
  if (!phoneDigits || phoneDigits.length < 10) {
    const xml = telephonyService.buildEnterPhoneResponse(lang, config.twilio.webhookBaseUrl);
    return res.type('text/xml').send(xml);
  }

  try {
    const normalizedPhone = PhoneVerificationService.normalizePhoneNumber(phoneDigits);
    const user = PhoneVerificationService.getVerifiedUserByPhone(normalizedPhone);

    // Create challenge via PhoneVerificationService (applies rate limit and secure hashing)
    const challenge = await PhoneVerificationService.createChallenge({
      phoneNumber: normalizedPhone,
      userId: user ? user.id : null
    });

    // Store in-call verification challenge state on session
    telephonySessionService.setVerificationChallenge(CallSid, {
      phoneNumber: normalizedPhone,
      challengeId: challenge.challengeId
    });

    const xml = telephonyService.buildEnterOtpResponse(lang, config.twilio.webhookBaseUrl);
    return res.type('text/xml').send(xml);
  } catch (err) {
    if (err instanceof PhoneVerificationError && err.code === 'RATE_LIMITED') {
      const waitMsg = err.message;
      const xml = telephonyService.buildActiveTurnResponse({
        language: lang,
        spokenMessage: waitMsg,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }

    const xml = telephonyService.buildEnterPhoneResponse(lang, config.twilio.webhookBaseUrl);
    return res.type('text/xml').send(xml);
  }
};

/**
 * 7. POST /api/telephony/verify/otp
 * Receives entered 6-digit OTP code, validates with constant-time scrypt check,
 * binds verified user ID to the session, and welcomes caller.
 */
const handleVerifyOtp = (req, res) => {
  const { CallSid, Digits } = req.body;
  if (!CallSid) {
    return res.status(400).send('Missing CallSid');
  }

  const session = telephonySessionService.getSession(CallSid) ||
    telephonySessionService.getOrCreateSession({ callSid: CallSid });
  const lang = session.language || 'en';

  if (!session.verificationPhone) {
    const fallbackUrl = `${config.twilio.webhookBaseUrl}/api/telephony/process-speech`;
    const response = new (require('twilio').twiml.VoiceResponse)();
    response.redirect({ method: 'POST' }, fallbackUrl);
    return res.type('text/xml').send(response.toString());
  }

  const otpDigits = (Digits || '').trim();

  try {
    const result = PhoneVerificationService.verifyOtp({
      phoneNumber: session.verificationPhone,
      otp: otpDigits
    });

    if (result.verified && result.userId) {
      // Bind verified user identity to this telephone session
      telephonySessionService.verifySession(CallSid, result.userId);

      const welcomeMsg = PROMPTS.verificationSuccess[lang] || PROMPTS.verificationSuccess.en;
      const xml = telephonyService.buildActiveTurnResponse({
        language: lang,
        spokenMessage: welcomeMsg,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    } else {
      // Phone was verified but no user account was associated with it
      telephonySessionService.clearVerificationChallenge(CallSid);
      const unregMsg = PROMPTS.unregisteredPhone[lang] || PROMPTS.unregisteredPhone.en;
      const xml = telephonyService.buildActiveTurnResponse({
        language: lang,
        spokenMessage: unregMsg,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }
  } catch (err) {
    session.verificationAttempts = (session.verificationAttempts || 0) + 1;

    if (session.verificationAttempts >= 3) {
      telephonySessionService.clearVerificationChallenge(CallSid);
      const failMsg = PROMPTS.verificationFailed[lang] || PROMPTS.verificationFailed.en;
      const xml = telephonyService.buildActiveTurnResponse({
        language: lang,
        spokenMessage: failMsg,
        baseUrl: config.twilio.webhookBaseUrl
      });
      return res.type('text/xml').send(xml);
    }

    // Reprompt for OTP
    const xml = telephonyService.buildEnterOtpResponse(lang, config.twilio.webhookBaseUrl);
    return res.type('text/xml').send(xml);
  }
};

const TERMINAL_CALL_STATUSES = new Set([
  'completed',
  'canceled',
  'failed',
  'busy',
  'no-answer'
]);

const NON_TERMINAL_CALL_STATUSES = new Set([
  'queued',
  'initiated',
  'ringing',
  'in-progress'
]);

/**
 * 8. POST /api/telephony/status-callback
 * Receives Twilio call status events and terminates completed/failed call sessions
 */
const handleStatusCallback = (req, res) => {
  const { CallSid, CallStatus, CallDuration, Duration } = req.body;

  // Validate presence and basic format of CallSid
  if (!CallSid || typeof CallSid !== 'string' || !CallSid.trim()) {
    return res.status(400).json({
      success: false,
      error: {
        message: 'Valid CallSid is required for telephony status callback',
        code: 'INVALID_CALL_SID'
      }
    });
  }

  // Validate presence and basic format of CallStatus
  if (!CallStatus || typeof CallStatus !== 'string' || !CallStatus.trim()) {
    return res.status(400).json({
      success: false,
      error: {
        message: 'Valid CallStatus is required for telephony status callback',
        code: 'INVALID_CALL_STATUS'
      }
    });
  }

  const cleanCallSid = CallSid.trim();
  const cleanStatus = CallStatus.toLowerCase().trim();

  // If status is terminal (completed, canceled, failed, busy, no-answer)
  if (TERMINAL_CALL_STATUSES.has(cleanStatus)) {
    // End session (idempotent: does nothing if session does not exist or was already deleted)
    const wasEnded = telephonySessionService.endSession(cleanCallSid);
    const duration = CallDuration || Duration || '0';

    // Safe operational logging only - NEVER log phone numbers, OTPs, or auth tokens
    console.log(`[Telephony Status Callback] CallSid: ${cleanCallSid} | Status: ${cleanStatus} | Duration: ${duration}s | SessionTerminated: ${wasEnded}`);

    return res.status(200).json({
      success: true,
      message: 'Call session successfully terminated',
      data: {
        callSid: cleanCallSid,
        callStatus: cleanStatus,
        sessionTerminated: wasEnded
      }
    });
  }

  // If status is non-terminal (queued, initiated, ringing, in-progress)
  // Do NOT create a new session, and do NOT delete existing session
  return res.status(200).json({
    success: true,
    message: 'Non-terminal call status acknowledged',
    data: {
      callSid: cleanCallSid,
      callStatus: cleanStatus,
      sessionTerminated: false
    }
  });
};

/**
 * 9. POST /api/telephony/simulate/call
 * Initiates an in-browser simulated call session (incoming or outgoing)
 */
const handleSimulateCall = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required for call simulation', code: 'UNAUTHORIZED' }
      });
    }

    const { mode, callerPhone, recipientPhone, language } = req.body || {};
    const result = telephonySimulatorService.startCall({
      userId,
      mode,
      callerPhone,
      recipientPhone,
      language
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 10. POST /api/telephony/simulate/interact
 * Submits speech or DTMF interaction to an active simulated call
 */
const handleSimulateInteract = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required', code: 'UNAUTHORIZED' }
      });
    }

    const { callSid, inputType, digits, speechResult, confidence } = req.body || {};
    if (!callSid) {
      return res.status(400).json({
        success: false,
        error: { message: 'callSid is required', code: 'INVALID_INPUT' }
      });
    }

    const result = await telephonySimulatorService.processInteraction({
      userId,
      callSid,
      inputType,
      digits,
      speechResult,
      confidence
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err.message && err.message.startsWith('FORBIDDEN')) {
      return res.status(403).json({
        success: false,
        error: { message: err.message, code: 'FORBIDDEN' }
      });
    }
    if (err.message && err.message.startsWith('SESSION_NOT_FOUND')) {
      return res.status(404).json({
        success: false,
        error: { message: err.message, code: 'SESSION_NOT_FOUND' }
      });
    }
    next(err);
  }
};

/**
 * 11. POST /api/telephony/simulate/hangup
 * Gracefully terminates a simulated call session
 */
const handleSimulateHangup = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required', code: 'UNAUTHORIZED' }
      });
    }

    const { callSid } = req.body || {};
    if (!callSid) {
      return res.status(400).json({
        success: false,
        error: { message: 'callSid is required', code: 'INVALID_INPUT' }
      });
    }

    const result = telephonySimulatorService.hangupCall({ userId, callSid });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 12. POST /api/telephony/outbound/initiate
 * Safely dispatches an outbound call (simulated by default when Twilio is unconfigured)
 */
const handleOutboundInitiate = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required', code: 'UNAUTHORIZED' }
      });
    }

    const { to, purpose, contextId } = req.body || {};
    const result = await telephonySimulatorService.dispatchOutboundCall({
      userId,
      to,
      purpose,
      contextId
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        error: { message: err.message, code: err.message.split(':')[0] || 'DISPATCH_ERROR' }
      });
    }
    next(err);
  }
};

module.exports = {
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
};
