/**
 * Telephony Simulator Service (Feature 1: AI Phone Call Agent)
 *
 * Provides high-fidelity in-browser simulation of telephone calls,
 * reusing the core TwiML VoiceResponse generation, persistent SQLite
 * session management, DTMF parsing, and cross-domain AI intent execution.
 *
 * Security Controls:
 * - Isolated by authenticated userId.
 * - Sessions prefixed with "sim_call_" to distinguish from real carrier calls.
 * - Enforces two-phase confirmation for all data-changing actions.
 * - Real Twilio calling disabled by default; strictly falls back to safe simulation.
 * - Zero secret or credential leakage in responses.
 */

const { telephonyService, PROMPTS, VOICE_CONFIG } = require('./telephony.service');
const telephonySessionService = require('./telephonySession.service');
const { AiTaskAssistantService } = require('./aiTaskAssistant.service');
const config = require('../config/env');
const twilio = require('twilio');

// In-memory transcript store for active simulation sessions (keyed by sim_call_*)
const simulationTranscripts = new Map();

class TelephonySimulatorService {
  /**
   * Start a simulated incoming or outgoing call session
   * @param {Object} params
   * @param {string} params.userId - Authenticated user ID
   * @param {'incoming'|'outgoing'} [params.mode='incoming']
   * @param {string} [params.callerPhone]
   * @param {string} [params.recipientPhone]
   * @param {'en'|'hi'|'gu'} [params.language='en']
   */
  startCall({ userId, mode = 'incoming', callerPhone = '+919876543210', recipientPhone = '+919876543210', language = 'en' }) {
    if (!userId) {
      throw new Error('UNAUTHORIZED: userId is required for call simulation');
    }

    const validLangs = ['en', 'hi', 'gu'];
    const chosenLang = validLangs.includes(language) ? language : 'en';

    const timestamp = Date.now();
    const randomHex = Math.random().toString(36).substring(2, 9);
    const callSid = `sim_call_${timestamp}_${randomHex}`;
    const targetPhone = mode === 'outgoing' ? recipientPhone : callerPhone;

    // Initialize or reuse persistent SQLite call session
    const session = telephonySessionService.getOrCreateSession({
      callSid,
      callerPhone: targetPhone,
      language: chosenLang,
      verifiedUserId: userId,
      isVerified: 1 // Authenticated web user is verified
    });

    // Initial greeting prompt based on mode and language
    let greetingText = '';
    if (mode === 'outgoing') {
      const outgoingGreetings = {
        en: 'Hello! This is Vaani AI calling on behalf of your virtual assistant. How can I assist you with your tasks, appointments, orders, or support today?',
        hi: 'नमस्ते! मैं वाणी एआई आपके वर्चुअल सहायक की ओर से कॉल कर रहा हूँ। आज मैं आपके कार्यों, अपॉइंटमेंट, ऑर्डर या सहायता में कैसे मदद कर सकता हूँ?',
        gu: 'નમસ્તે! હું તમારા વર્ચ્યુઅલ સહાયક વતી વાણી એઆઈમાંથી કૉલ કરી રહ્યો છું. આજે હું તમારા કાર્યો, એપોઇન્ટમેન્ટ, ઓર્ડર કે સપોર્ટમાં કેવી રીતે મદદ કરી શકું?'
      };
      greetingText = outgoingGreetings[chosenLang] || outgoingGreetings.en;
    } else {
      const incomingGreetings = {
        en: 'Welcome to Vaani AI Phone Assistant. How can I help you today? You can manage tasks, book appointments, track orders, or contact support.',
        hi: 'वाणी एआई फ़ोन सहायक में आपका स्वागत है। मैं आपकी क्या मदद कर सकता हूँ? आप कार्य प्रबंधित कर सकते हैं, अपॉइंटमेंट बुक कर सकते हैं, ऑर्डर ट्रैक कर सकते हैं या सहायता ले सकते हैं।',
        gu: 'વાણી એઆઈ ફોન આસિસ્ટન્ટમાં આપનું સ્વાગત છે. હું આજે તમારી શું મદદ કરી શકું? તમે કાર્યો મેનેજ કરી શકો છો, એપોઇન્ટમેન્ટ બુક કરી શકો છો, ઓર્ડર ટ્રેક કરી શકો છો અથવા સપોર્ટ મેળવી શકો છો.'
      };
      greetingText = incomingGreetings[chosenLang] || incomingGreetings.en;
    }

    // Build realistic TwiML representation
    const twiml = telephonyService.buildActiveTurnResponse({
      language: chosenLang,
      spokenMessage: greetingText,
      baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
    });

    const initialTranscript = [
      {
        speaker: 'agent',
        text: greetingText,
        timestamp: Date.now()
      }
    ];

    simulationTranscripts.set(callSid, {
      userId,
      mode,
      language: chosenLang,
      startedAt: Date.now(),
      transcript: initialTranscript,
      lastTwiml: twiml,
      lastAgentPrompt: greetingText
    });

    return {
      callSid,
      mode,
      callState: 'connected',
      language: chosenLang,
      callerPhone: targetPhone,
      prompt: greetingText,
      twiml,
      expectedInput: 'speech|dtmf',
      transcript: initialTranscript,
      supportedDomains: ['tasks', 'appointments', 'orders', 'support']
    };
  }

  /**
   * Interact with an active simulated call via speech transcript or DTMF digits
   */
  async processInteraction({ userId, callSid, inputType = 'speech', digits = null, speechResult = null, confidence = 0.95 }) {
    if (!userId) {
      throw new Error('UNAUTHORIZED: userId is required');
    }
    if (!callSid || !callSid.startsWith('sim_call_')) {
      throw new Error('INVALID_CALL_SID: Call must be an active simulated session');
    }

    const sessionData = simulationTranscripts.get(callSid);
    const session = telephonySessionService.getSession(callSid);

    if (!session || !sessionData) {
      throw new Error('SESSION_NOT_FOUND: Simulated call session has expired or was terminated');
    }

    if (session.verifiedUserId !== userId && sessionData.userId !== userId) {
      throw new Error('FORBIDDEN: You do not own this simulation session');
    }

    const currentLang = session.language || sessionData.language || 'en';
    let agentResponse = '';
    let actionPending = null;
    let callState = 'connected';
    let rawTwiml = '';

    // Record Caller turn in transcript
    const userTurnText = inputType === 'dtmf' ? `[Keypad Press: ${digits}]` : (speechResult || '').trim();
    if (userTurnText) {
      sessionData.transcript.push({
        speaker: 'caller',
        text: userTurnText,
        inputType,
        timestamp: Date.now()
      });
    }

    // Check for explicit hangup / goodbye
    const lowerSpeech = (speechResult || '').toLowerCase().trim();
    if (
      lowerSpeech === 'goodbye' ||
      lowerSpeech === 'bye' ||
      lowerSpeech === 'अलविदा' ||
      lowerSpeech === 'આવજો' ||
      (inputType === 'dtmf' && digits === '#')
    ) {
      return this.hangupCall({ userId, callSid });
    }

    // Check if there is an existing pending action awaiting confirmation
    if (session.pendingAction) {
      let pendingObj = null;
      try {
        pendingObj = JSON.parse(session.pendingAction);
      } catch {
        pendingObj = null;
      }

      if (pendingObj && pendingObj.actionId) {
        // Parse confirmation
        const isConfirmed = telephonyService.parseConfirmation(digits, speechResult);

        if (isConfirmed === true) {
          // Execute confirmed action via AiTaskAssistantService
          try {
            const confirmedResult = await AiTaskAssistantService.confirmTaskAction({
              actionId: pendingObj.actionId,
              userId,
              language: currentLang
            });

            session.pendingAction = null;
            agentResponse = confirmedResult.spokenMessage || 'Action confirmed and executed successfully.';
            rawTwiml = telephonyService.buildActiveTurnResponse({
              language: currentLang,
              spokenMessage: agentResponse,
              baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
            });
          } catch (err) {
            session.pendingAction = null;
            agentResponse = `Sorry, execution failed: ${err.message || 'unknown error'}`;
            rawTwiml = telephonyService.buildActiveTurnResponse({
              language: currentLang,
              spokenMessage: agentResponse,
              baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
            });
          }
        } else if (isConfirmed === false) {
          // Action cancelled
          session.pendingAction = null;
          agentResponse = PROMPTS.actionCancelled[currentLang] || PROMPTS.actionCancelled.en;
          rawTwiml = telephonyService.buildActiveTurnResponse({
            language: currentLang,
            spokenMessage: agentResponse,
            baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
          });
        } else {
          // Neither confirmed nor cancelled - re-prompt
          const reprompt = PROMPTS.confirmActionSuffix[currentLang] || PROMPTS.confirmActionSuffix.en;
          agentResponse = `${pendingObj.spokenMessage || 'Please confirm the pending action.'} ${reprompt}`;
          actionPending = pendingObj;
          rawTwiml = telephonyService.buildConfirmActionResponse({
            language: currentLang,
            actionPrompt: agentResponse,
            baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
          });
        }

        sessionData.transcript.push({
          speaker: 'agent',
          text: agentResponse,
          timestamp: Date.now()
        });
        sessionData.lastTwiml = rawTwiml;
        sessionData.lastAgentPrompt = agentResponse;

        return {
          callSid,
          callState,
          language: currentLang,
          agentResponse,
          twiml: rawTwiml,
          actionPending: session.pendingAction ? pendingObj : null,
          transcript: sessionData.transcript
        };
      }
    }

    // Handle Language Switch DTMF shortcuts (1=EN, 2=HI, 3=GU) if user just keyed digits
    if (inputType === 'dtmf' && ['1', '2', '3'].includes(String(digits).trim())) {
      const langMap = { '1': 'en', '2': 'hi', '3': 'gu' };
      const newLang = langMap[String(digits).trim()];
      session.language = newLang;
      sessionData.language = newLang;

      agentResponse = PROMPTS.languageSelected[newLang] || PROMPTS.languageSelected.en;
      rawTwiml = telephonyService.buildActiveTurnResponse({
        language: newLang,
        spokenMessage: agentResponse,
        baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
      });

      sessionData.transcript.push({
        speaker: 'agent',
        text: agentResponse,
        timestamp: Date.now()
      });
      sessionData.lastTwiml = rawTwiml;
      sessionData.lastAgentPrompt = agentResponse;

      return {
        callSid,
        callState,
        language: newLang,
        agentResponse,
        twiml: rawTwiml,
        actionPending: null,
        transcript: sessionData.transcript
      };
    }

    // Process general speech command through AiTaskAssistantService
    const cleanSpeech = (speechResult || '').trim();
    if (!cleanSpeech) {
      agentResponse = PROMPTS.silenceWarning[currentLang] || PROMPTS.silenceWarning.en;
      rawTwiml = telephonyService.buildSilenceResponse({
        language: currentLang,
        isFinal: false,
        baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
      });
    } else {
      try {
        const aiResult = await AiTaskAssistantService.processTaskCommand({
          message: cleanSpeech,
          language: currentLang,
          userId
        });

        if (aiResult.requiresConfirmation) {
          // Store pending action in SQLite call session
          const pendingActionData = {
            actionId: aiResult.actionId,
            actionType: aiResult.actionType,
            intent: aiResult.intent,
            payload: aiResult.preview,
            spokenMessage: aiResult.spokenMessage
          };
          session.pendingAction = JSON.stringify(pendingActionData);
          actionPending = pendingActionData;

          const suffix = PROMPTS.confirmActionSuffix[currentLang] || PROMPTS.confirmActionSuffix.en;
          agentResponse = `${aiResult.spokenMessage} ${suffix}`;
          rawTwiml = telephonyService.buildConfirmActionResponse({
            language: currentLang,
            actionPrompt: agentResponse,
            baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
          });
        } else {
          // Direct execution (e.g. TRACK_ORDER, LIST_TASKS, GENERAL_CONVERSATION)
          agentResponse = aiResult.spokenMessage || 'Processed successfully.';
          rawTwiml = telephonyService.buildActiveTurnResponse({
            language: currentLang,
            spokenMessage: agentResponse,
            baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
          });
        }
      } catch (err) {
        if (err.statusCode === 429 || err.code === 'QUOTA_EXCEEDED') {
          agentResponse = PROMPTS.quotaLimit[currentLang] || PROMPTS.quotaLimit.en;
          rawTwiml = telephonyService.buildQuotaExhaustedResponse(currentLang);
          callState = 'completed';
        } else {
          agentResponse = `Error processing request: ${err.message || 'unknown error'}`;
          rawTwiml = telephonyService.buildActiveTurnResponse({
            language: currentLang,
            spokenMessage: agentResponse,
            baseUrl: config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'
          });
        }
      }
    }

    sessionData.transcript.push({
      speaker: 'agent',
      text: agentResponse,
      timestamp: Date.now()
    });
    sessionData.lastTwiml = rawTwiml;
    sessionData.lastAgentPrompt = agentResponse;

    return {
      callSid,
      callState,
      language: currentLang,
      agentResponse,
      twiml: rawTwiml,
      actionPending,
      transcript: sessionData.transcript
    };
  }

  /**
   * Terminate a simulated call session
   */
  hangupCall({ userId, callSid }) {
    if (!userId) {
      throw new Error('UNAUTHORIZED: userId is required');
    }
    if (!callSid) {
      throw new Error('INVALID_CALL_SID: CallSid is required');
    }

    const sessionData = simulationTranscripts.get(callSid);
    const session = telephonySessionService.getSession(callSid);

    const lang = (session && session.language) || (sessionData && sessionData.language) || 'en';
    const goodbyeText = PROMPTS.goodbye[lang] || PROMPTS.goodbye.en;
    const goodbyeTwiml = telephonyService.buildGoodbyeResponse(lang);

    const duration = sessionData ? Math.round((Date.now() - sessionData.startedAt) / 1000) : 0;

    if (sessionData) {
      sessionData.transcript.push({
        speaker: 'agent',
        text: goodbyeText,
        timestamp: Date.now()
      });
      sessionData.lastTwiml = goodbyeTwiml;
    }

    // Clean up persistent session
    telephonySessionService.endSession(callSid);

    return {
      callSid,
      callState: 'completed',
      duration,
      agentResponse: goodbyeText,
      twiml: goodbyeTwiml,
      transcript: sessionData ? sessionData.transcript : []
    };
  }

  /**
   * Safe Outbound Dispatcher
   * Rules:
   * - Real calling disabled by default.
   * - Never initiate real calls during tests or if Twilio is unconfigured.
   * - Destination number must adhere to E.164.
   * - Never leak auth tokens or secrets.
   */
  async dispatchOutboundCall({ userId, to, purpose = 'general_assistance', contextId = null }) {
    if (!userId) {
      throw new Error('UNAUTHORIZED: Authentication required to dispatch outbound calls');
    }

    // Strict E.164 phone validation: + followed by 1 to 15 digits
    const e164Regex = /^\+[1-9]\d{1,14}$/;
    const cleanTo = (to || '').trim();
    if (!e164Regex.test(cleanTo)) {
      const err = new Error('INVALID_PHONE_NUMBER: Destination must be a valid E.164 phone number (e.g. +919876543210)');
      err.statusCode = 400;
      throw err;
    }

    // Check Twilio configuration status
    const isConfigured = config.twilio.isConfigured;

    if (!isConfigured) {
      // Safe fallback: Return simulated outbound dispatch without placing a live carrier call
      const timestamp = Date.now();
      const simSid = `sim_call_out_${timestamp}_${Math.random().toString(36).substring(2, 8)}`;

      return {
        success: true,
        simulated: true,
        callSid: simSid,
        destination: cleanTo,
        purpose,
        contextId,
        status: 'queued_simulator',
        message: 'Twilio carrier credentials are not configured. Outbound call dispatched to Virtual Phone Simulator for safe live demonstration.',
        twimlWebhookUrl: `${config.twilio.webhookBaseUrl || 'https://telephony.vaani.ai'}/api/telephony/incoming`
      };
    }

    // Real Twilio carrier call execution (Only when credentials are fully configured)
    try {
      const client = twilio(config.twilio.accountSid, config.twilio.authToken);
      const call = await client.calls.create({
        to: cleanTo,
        from: config.twilio.phoneNumber,
        url: `${config.twilio.webhookBaseUrl}/api/telephony/incoming`,
        statusCallback: `${config.twilio.webhookBaseUrl}/api/telephony/status-callback`,
        statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed']
      });

      return {
        success: true,
        simulated: false,
        callSid: call.sid,
        destination: cleanTo,
        purpose,
        status: call.status,
        message: 'Outbound carrier call placed successfully via Twilio.'
      };
    } catch (twilioErr) {
      const err = new Error(`TWILIO_DISPATCH_FAILED: ${twilioErr.message || 'Carrier call failed'}`);
      err.statusCode = 502;
      throw err;
    }
  }
}

module.exports = new TelephonySimulatorService();
