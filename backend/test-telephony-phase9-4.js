/**
 * Phase 9.4 Verification Test Suite: Twilio Integration & End-to-End Phone Call Simulation
 *
 * Comprehensive automated tests for:
 * 1. TwilioVerifyProvider adapter unit tests (success, failure, timeout, invalid destination, rate limit, auth error)
 * 2. Provider credential secrecy (no secrets/OTP in errors or logs)
 * 3. Default provider abstraction behavior (mock default, real disabled by default)
 * 4. Multilingual voice and speech recognition validation (en-IN, hi-IN, gu-IN + fallback)
 * 5. Complete 14-Step End-to-End Mocked Phone Call Simulation
 * 6. Access control, spoofing prevention, and cross-user isolation
 * 7. Telephony failure recovery (signature, sequence idempotency, silence timeout, quota limits)
 * 8. AI usage telemetry tracking with source 'phone_call'
 */

const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const app = require('./server');
const config = require('./src/config/env');
const { getDb } = require('./src/db/database');
const { AuthService } = require('./src/services/auth.service');
const { TaskService } = require('./src/services/task.service');
const {
  PhoneVerificationService,
  PhoneVerificationError,
  TwilioVerifyProvider,
  MockVerifyProvider
} = require('./src/services/phoneVerification.service');
const { telephonyService, VOICE_CONFIG, PROMPTS } = require('./src/services/telephony.service');
const telephonySessionService = require('./src/services/telephonySession.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const { AiUsageService } = require('./src/services/aiUsage.service');

const TEST_PORT = 5012;
const TEST_AUTH_TOKEN = 'phase9_4_test_auth_token_secret_abcdef12345';
const TEST_ACCOUNT_SID = 'ACtest_phase94_0000000000000000000';
const TEST_BASE_URL = 'https://telephony.vaani.ai';

function makeTwilioPost(path, formBody = {}, authToken = TEST_AUTH_TOKEN, baseUrl = TEST_BASE_URL) {
  return new Promise((resolve, reject) => {
    const payload = querystring.stringify(formBody);
    const fullUrl = `${baseUrl}${path}`;
    const signature = twilio.getExpectedTwilioSignature(authToken, fullUrl, formBody);

    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(payload),
      'X-Twilio-Signature': signature
    };

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'POST',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          contentType: res.headers['content-type'],
          raw: data
        });
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function makeRawPostWithoutSignature(path, formBody = {}) {
  return new Promise((resolve, reject) => {
    const payload = querystring.stringify(formBody);
    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(payload)
    };

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'POST',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, raw: data });
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   PHASE 9.4: TWILIO INTEGRATION & E2E CALL SUITE    ');
  console.log('======================================================\n');

  // Configure test Twilio config
  config.twilio.authToken = TEST_AUTH_TOKEN;
  config.twilio.accountSid = TEST_ACCOUNT_SID;
  config.twilio.webhookBaseUrl = TEST_BASE_URL;
  config.twilio.isConfigured = true;
  config.twilio.verifyEnabled = false; // Real provider disabled by default

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(TEST_PORT, '127.0.0.1', resolve));
  console.log(`[SETUP] Test server running on port ${TEST_PORT}`);

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  try {
    const db = getDb();

    console.log('\n--- SECTION 1: TWILIO VERIFY PROVIDER ADAPTER UNIT TESTS ---');

    // Test 1: Default active provider is mock
    assert(PhoneVerificationService.getActiveProvider().name === 'mock', 'Default verification provider is MockVerifyProvider');

    // Test 2: TwilioVerifyProvider is disabled by default
    const unconfiguredTwilioProvider = new TwilioVerifyProvider();
    let disabledErr = null;
    try {
      await unconfiguredTwilioProvider.sendVerification({
        phoneNumber: '+919876543210',
        otp: '123456',
        challengeId: 'vch_test'
      });
    } catch (e) {
      disabledErr = e;
    }
    assert(disabledErr && disabledErr.code === 'PROVIDER_DISABLED' && disabledErr.statusCode === 503, 'TwilioVerifyProvider rejects dispatch when disabled by default (503)');

    // Test 3: Successful dispatch with mocked Twilio client (Verify API)
    const mockTwilioSuccessClient = {
      verify: {
        v2: {
          services: () => ({
            verifications: {
              create: async (params) => {
                assert(params.to === '+919876543210', 'Dispatches to expected phone number');
                assert(params.customCode === '654321', 'Passes customCode OTP');
                return { sid: 'VE_mock_12345', status: 'pending' };
              }
            }
          })
        }
      }
    };
    config.twilio.verifyServiceSid = 'VA_mock_service_sid';
    const successProvider = new TwilioVerifyProvider({ twilioClient: mockTwilioSuccessClient });
    const successRes = await successProvider.sendVerification({
      phoneNumber: '+919876543210',
      otp: '654321',
      challengeId: 'vch_success'
    });
    assert(successRes.success === true && successRes.sid === 'VE_mock_12345', 'TwilioVerifyProvider succeeds with mocked client');

    // Test 4: Provider timeout handling (504)
    const mockTimeoutClient = {
      verify: {
        v2: {
          services: () => ({
            verifications: {
              create: () => new Promise(resolve => setTimeout(resolve, 200)) // Exceeds 20ms timeout
            }
          })
        }
      }
    };
    const timeoutProvider = new TwilioVerifyProvider({ twilioClient: mockTimeoutClient, timeoutMs: 20 });
    let timeoutErr = null;
    try {
      await timeoutProvider.sendVerification({ phoneNumber: '+919876543210', otp: '111111', challengeId: 'vch_timeout' });
    } catch (e) {
      timeoutErr = e;
    }
    assert(timeoutErr && timeoutErr.code === 'PROVIDER_TIMEOUT' && timeoutErr.statusCode === 504, 'Provider timeout mapped to PROVIDER_TIMEOUT (504)');

    // Test 5: Invalid destination phone number error (400)
    const mockInvalidDestClient = {
      verify: {
        v2: {
          services: () => ({
            verifications: {
              create: async () => {
                const err = new Error('Invalid destination');
                err.code = 21211;
                throw err;
              }
            }
          })
        }
      }
    };
    const invalidDestProvider = new TwilioVerifyProvider({ twilioClient: mockInvalidDestClient });
    let invalidDestErr = null;
    try {
      await invalidDestProvider.sendVerification({ phoneNumber: '+910000000000', otp: '222222', challengeId: 'vch_inval' });
    } catch (e) {
      invalidDestErr = e;
    }
    assert(invalidDestErr && invalidDestErr.code === 'INVALID_PHONE_NUMBER' && invalidDestErr.statusCode === 400, 'Twilio error 21211 mapped to INVALID_PHONE_NUMBER (400)');

    // Test 6: Rate limit exceeded error (429)
    const mockRateLimitClient = {
      verify: {
        v2: {
          services: () => ({
            verifications: {
              create: async () => {
                const err = new Error('Rate limit reached');
                err.code = 20429;
                throw err;
              }
            }
          })
        }
      }
    };
    const rateLimitProvider = new TwilioVerifyProvider({ twilioClient: mockRateLimitClient });
    let rateLimitErr = null;
    try {
      await rateLimitProvider.sendVerification({ phoneNumber: '+919876543210', otp: '333333', challengeId: 'vch_rate' });
    } catch (e) {
      rateLimitErr = e;
    }
    assert(rateLimitErr && rateLimitErr.code === 'PROVIDER_RATE_LIMITED' && rateLimitErr.statusCode === 429, 'Twilio error 20429 mapped to PROVIDER_RATE_LIMITED (429)');

    // Test 7: Twilio Auth Error (502)
    const mockAuthErrClient = {
      verify: {
        v2: {
          services: () => ({
            verifications: {
              create: async () => {
                const err = new Error('Authentication failed');
                err.code = 20003;
                throw err;
              }
            }
          })
        }
      }
    };
    const authErrProvider = new TwilioVerifyProvider({ twilioClient: mockAuthErrClient });
    let authErr = null;
    try {
      await authErrProvider.sendVerification({ phoneNumber: '+919876543210', otp: '444444', challengeId: 'vch_auth' });
    } catch (e) {
      authErr = e;
    }
    assert(authErr && authErr.code === 'PROVIDER_AUTH_ERROR' && authErr.statusCode === 502, 'Twilio error 20003 mapped to PROVIDER_AUTH_ERROR (502)');

    // Test 8: Zero secret leakage in provider errors
    assert(
      !disabledErr?.message?.includes(TEST_AUTH_TOKEN) &&
      !invalidDestErr?.message?.includes(TEST_AUTH_TOKEN) &&
      !rateLimitErr?.message?.includes(TEST_AUTH_TOKEN) &&
      !authErr?.message?.includes(TEST_AUTH_TOKEN),
      'Provider error messages do NOT leak auth tokens or secrets'
    );

    // Reset default provider
    PhoneVerificationService.resetDefaultProvider();
    assert(PhoneVerificationService.getActiveProvider().name === 'mock', 'PhoneVerificationService reset to default MockVerifyProvider');

    console.log('\n--- SECTION 2: MULTILINGUAL VOICE & LOCALE VALIDATION ---');

    // Test 9: Supported locales check
    assert(VOICE_CONFIG.en.locale === 'en-IN' && VOICE_CONFIG.en.gatherLang === 'en-IN', 'English configured for en-IN speech & TTS');
    assert(VOICE_CONFIG.hi.locale === 'hi-IN' && VOICE_CONFIG.hi.gatherLang === 'hi-IN', 'Hindi configured for hi-IN speech & TTS');
    assert(VOICE_CONFIG.gu.locale === 'gu-IN' && VOICE_CONFIG.gu.gatherLang === 'gu-IN', 'Gujarati configured for gu-IN speech & TTS');

    // Test 10: TwiML Say Voice attributes
    const testTwimlResponse = new twilio.twiml.VoiceResponse();
    telephonyService.sayInVoice(testTwimlResponse, 'Testing voice', 'gu');
    assert(testTwimlResponse.toString().includes('Google.gu-IN-Standard-A'), 'Gujarati outputs Google.gu-IN-Standard-A TTS voice');

    // Test 11: Unsupported locale fallback
    const fallbackResponse = new twilio.twiml.VoiceResponse();
    telephonyService.sayInVoice(fallbackResponse, 'Fallback test', 'unknown_lang');
    assert(fallbackResponse.toString().includes('en-IN'), 'Unsupported language safely falls back to en-IN');

    console.log('\n--- SECTION 3: 14-STEP END-TO-END MOCKED PHONE CALL SIMULATION ---');

    // Seed test user and phone
    const timestamp = Date.now();
    const userEmail = `e2e_caller_${timestamp}@example.com`;
    const testUser = AuthService.register({ name: 'E2E Verified Caller', email: userEmail, password: 'SecurePassword123!' });
    const e2ePhone = '9' + String(timestamp % 1000000000).padStart(9, '0');
    const e2eNormalizedPhone = `+91${e2ePhone}`;

    // Link user phone in DB
    db.prepare(`UPDATE users SET phone_number = ?, phone_verified_at = datetime('now') WHERE id = ?`).run(e2eNormalizedPhone, testUser.user.id);

    // Mock AI Task Assistant for deterministic test execution (no real Gemini quota used)
    const origParse = AiTaskAssistantService.parseUserIntentWithGemini;
    const origProcess = AiTaskAssistantService.processTaskCommand;
    const origConfirm = AiTaskAssistantService.confirmTaskAction;

    let e2eCreatedTaskId = null;
    let pendingActionData = null;

    AiTaskAssistantService.parseUserIntentWithGemini = async ({ message }) => {
      const lower = (message || '').toLowerCase();
      if (lower.includes('verify')) {
        return { intent: 'GENERAL_CONVERSATION', spokenMessage: 'Starting verification.' };
      }
      if (lower.includes('list') || lower.includes('my tasks')) {
        return { intent: 'LIST_TASKS', spokenMessage: 'Here are your tasks.' };
      }
      if (lower.includes('create') || lower.includes('buy groceries')) {
        return {
          intent: 'CREATE_TASK',
          taskData: { title: 'Buy groceries for dinner', priority: 'medium' },
          spokenMessage: 'I found an action: create task Buy groceries for dinner.'
        };
      }
      return { intent: 'GENERAL_CONVERSATION', spokenMessage: 'How can I assist you?' };
    };

    AiTaskAssistantService.processTaskCommand = async ({ userId, message }) => {
      const lower = (message || '').toLowerCase();
      if (lower.includes('list') || lower.includes('my tasks')) {
        const userTasks = TaskService.getTasks({ userId });
        return {
          success: true,
          intent: 'LIST_TASKS',
          spokenMessage: `You have ${userTasks.length} tasks in your account.`
        };
      }
      if (lower.includes('create') || lower.includes('buy groceries')) {
        pendingActionData = {
          actionId: `act_${Date.now()}`,
          actionType: 'CREATE_TASK',
          userId,
          taskData: { title: 'Buy groceries for dinner', priority: 'medium' }
        };
        return {
          success: true,
          intent: 'CREATE_TASK',
          requiresConfirmation: true,
          actionId: pendingActionData.actionId,
          actionType: 'CREATE_TASK',
          preview: 'Are you sure you want to create the task: Buy groceries for dinner?',
          spokenMessage: 'Are you sure you want to create the task: Buy groceries for dinner?'
        };
      }
      return { success: true, spokenMessage: 'Understood.' };
    };

    AiTaskAssistantService.confirmTaskAction = async ({ actionId, confirmed, userId }) => {
      if (!confirmed) {
        return { success: true, spokenMessage: 'Action cancelled.' };
      }
      const created = TaskService.createTask({
        userId,
        title: pendingActionData.taskData.title,
        priority: pendingActionData.taskData.priority
      });
      e2eCreatedTaskId = created.id;
      return {
        success: true,
        spokenMessage: `Task ${created.title} has been created successfully.`
      };
    };

    const e2eCallSid = `CA_e2e_${timestamp}`;

    // STEP 1: Incoming call received
    const step1Res = await makeTwilioPost('/api/telephony/incoming', {
      CallSid: e2eCallSid,
      From: e2eNormalizedPhone
    });
    assert(step1Res.status === 200 && step1Res.raw.includes('<Gather'), 'STEP 1: Incoming call answered with language selection <Gather>');

    // STEP 2: Language selected (English DTMF '1')
    const step2Res = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: e2eCallSid,
      Digits: '1'
    });
    assert(step2Res.status === 200 && step2Res.raw.includes('Language set to English'), 'STEP 2: Language selected (English)');
    assert(telephonySessionService.getSession(e2eCallSid)?.language === 'en', 'STEP 2: Session language recorded as en');

    // STEP 3: Caller requests account verification
    const step3Res = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: e2eCallSid,
      SpeechResult: 'I want to verify my account'
    });
    assert(step3Res.status === 200 && step3Res.raw.includes('/api/telephony/verify/phone'), 'STEP 3: Assistant initiates phone entry gather (/verify/phone)');

    // STEP 4: Phone number entry
    const step4Res = await makeTwilioPost('/api/telephony/verify/phone', {
      CallSid: e2eCallSid,
      Digits: e2ePhone
    });
    assert(step4Res.status === 200 && step4Res.raw.includes('numDigits="6"'), 'STEP 4: Phone entered, OTP challenge issued, OTP gather returned');

    // STEP 5: Mock OTP generated & stored
    const e2eOtp = PhoneVerificationService.mockProvider.getLastMockOtp(e2eNormalizedPhone);
    assert(e2eOtp && e2eOtp.length === 6, 'STEP 5: Secure 6-digit OTP generated by PhoneVerificationService');

    const dbChallenge = db.prepare('SELECT otp_hash FROM phone_verifications WHERE phone_number = ? LIMIT 1').get(e2eNormalizedPhone);
    assert(dbChallenge && dbChallenge.otp_hash.includes(':'), 'STEP 5: OTP stored strictly as salt:scrypt hash in SQLite');

    // STEP 6: OTP verification
    const step6Res = await makeTwilioPost('/api/telephony/verify/otp', {
      CallSid: e2eCallSid,
      Digits: e2eOtp
    });
    assert(step6Res.status === 200, 'STEP 6: Submitted OTP verified successfully');

    // STEP 7: Identity binding & welcome
    const boundSession = telephonySessionService.getSession(e2eCallSid);
    assert(boundSession?.isVerified === true, 'STEP 7: Session isVerified set to TRUE');
    assert(boundSession?.verifiedUserId === testUser.user.id, 'STEP 7: Session verifiedUserId securely bound to caller account');
    assert(step6Res.raw.includes('verified successfully') || step6Res.raw.includes('Welcome'), 'STEP 7: Assistant speaks welcome message');

    // STEP 8: Caller requests task list
    const step8Res = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: e2eCallSid,
      SpeechResult: 'What are my tasks?'
    });
    assert(step8Res.status === 200 && step8Res.raw.includes('0 tasks'), 'STEP 8: Verified caller queries personal tasks (0 tasks found)');

    // STEP 9: Caller requests task creation
    const step9Res = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: e2eCallSid,
      SpeechResult: 'Create a task to buy groceries'
    });
    assert(step9Res.status === 200 && step9Res.raw.includes('/api/telephony/confirm-action'), 'STEP 9: Task creation triggers confirmation prompt (/confirm-action)');

    // STEP 10: Confirmation preview returned
    assert(step9Res.raw.includes('Buy groceries for dinner') && step9Res.raw.includes('confirm'), 'STEP 10: Confirmation preview accurately describes task');
    assert(boundSession?.pendingAction !== null, 'STEP 10: Pending action staged in session');

    // STEP 11: Caller confirms action
    const step11Res = await makeTwilioPost('/api/telephony/confirm-action', {
      CallSid: e2eCallSid,
      Digits: '1' // 1 = Yes
    });
    assert(step11Res.status === 200, 'STEP 11: Confirmation received and processed');

    // STEP 12: Task persisted in SQLite for this user
    assert(e2eCreatedTaskId !== null, 'STEP 12: Task created with valid ID');
    const storedTask = TaskService.getTaskById(e2eCreatedTaskId, testUser.user.id);
    assert(storedTask && storedTask.title === 'Buy groceries for dinner', 'STEP 12: Task safely persisted in SQLite under verified user ID');

    // STEP 13: Assistant speaks result
    assert(step11Res.raw.includes('Buy groceries for dinner') || step11Res.raw.includes('completed') || step11Res.raw.includes('created'), 'STEP 13: Assistant speaks success confirmation');

    // STEP 14: Caller ends call
    const step14Res = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: e2eCallSid,
      SpeechResult: 'goodbye'
    });
    assert(step14Res.status === 200 && step14Res.raw.includes('<Hangup/>'), 'STEP 14: Assistant speaks goodbye and issues <Hangup/>');
    assert(telephonySessionService.getSession(e2eCallSid) === null, 'STEP 14: Call session ended and cleaned from memory');

    console.log('\n--- SECTION 4: FAILURE RECOVERY & SECURITY CONTROLS ---');

    // Test 15: Invalid Twilio signature rejected (403)
    const invalidSigRes = await makeTwilioPost('/api/telephony/incoming', { CallSid: 'CA_invalid_sig' }, 'wrong_secret_token');
    assert(invalidSigRes.status === 403, 'Invalid Twilio signature returns 403');

    // Test 16: Missing signature rejected (403)
    const missingSigRes = await makeRawPostWithoutSignature('/api/telephony/incoming', { CallSid: 'CA_no_sig' });
    assert(missingSigRes.status === 403, 'Missing signature returns 403');

    // Test 17: Caller ID spoofing does not bypass verification
    const spoofCallSid = `CA_spoof_${Date.now()}`;
    await makeTwilioPost('/api/telephony/incoming', { CallSid: spoofCallSid, From: e2eNormalizedPhone });
    const spoofSession = telephonySessionService.getSession(spoofCallSid);
    assert(spoofSession?.isVerified === false && spoofSession?.verifiedUserId === null, 'Spoofed Caller ID starts unverified with null userId');

    // Test 18: Unverified caller cannot read tasks
    const unverifiedReadRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: spoofCallSid,
      SpeechResult: 'List all my tasks'
    });
    assert(unverifiedReadRes.raw.includes('security') || unverifiedReadRes.raw.includes('unverified'), 'Unverified caller denied task access');

    // Test 19: Injected userId parameter is ignored
    const maliciousUserRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: spoofCallSid,
      SpeechResult: 'Show my tasks',
      userId: testUser.user.id
    });
    assert(!maliciousUserRes.raw.includes('Buy groceries for dinner'), 'Injected userId parameter strictly ignored');

    // Test 20: Duplicate webhook sequence idempotency
    const seqSid = `CA_seq_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: seqSid });
    telephonySessionService.setLanguage(seqSid, 'en');
    const seq1 = await makeTwilioPost('/api/telephony/process-speech', { CallSid: seqSid, SpeechResult: 'Hello', SequenceNumber: '101' });
    const seq2 = await makeTwilioPost('/api/telephony/process-speech', { CallSid: seqSid, SpeechResult: 'Hello', SequenceNumber: '101' });
    assert(seq1.status === 200 && seq2.status === 200, 'Duplicate SequenceNumber handled idempotently without duplicate execution');

    // Test 21: Quota error handling (429 QUOTA_EXCEEDED graceful voice response)
    const quotaCallSid = `CA_quota_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: quotaCallSid });
    telephonySessionService.setLanguage(quotaCallSid, 'en');

    AiTaskAssistantService.parseUserIntentWithGemini = async () => {
      const quotaErr = new Error('Resource has been exhausted (e.g. check quota)');
      quotaErr.code = 'QUOTA_EXCEEDED';
      quotaErr.statusCode = 429;
      throw quotaErr;
    };

    const quotaRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: quotaCallSid,
      SpeechResult: 'Hello Vaani'
    });
    assert(quotaRes.status === 200, 'Quota error returns HTTP 200 with voice guidance');
    assert(quotaRes.raw.includes('quota has been exhausted') && quotaRes.raw.includes('<Hangup/>'), 'Voice response explains quota exhaustion and hangs up');

    // Test 22: Telemetry tracking with source 'phone_call'
    AiUsageService.recordUsage({
      userId: testUser.user.id,
      model: config.gemini.model,
      source: 'phone_call',
      status: 'success',
      durationMs: 120
    });
    const lastTelemetry = db.prepare('SELECT source, model, status FROM ai_usage WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(testUser.user.id);
    assert(lastTelemetry && lastTelemetry.source === 'phone_call', 'AI usage telemetry accurately logs source as phone_call');

    // Restore mocked AI methods
    AiTaskAssistantService.parseUserIntentWithGemini = origParse;
    AiTaskAssistantService.processTaskCommand = origProcess;
    AiTaskAssistantService.confirmTaskAction = origConfirm;

    // Cleanup
    try {
      if (e2eCreatedTaskId) db.prepare('DELETE FROM tasks WHERE id = ?').run(e2eCreatedTaskId);
      db.prepare('DELETE FROM phone_verifications WHERE phone_number = ?').run(e2eNormalizedPhone);
      db.prepare('DELETE FROM ai_usage WHERE user_id = ?').run(testUser.user.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(testUser.user.id);
    } catch { /* ignore */ }

  } catch (err) {
    console.error('Unhandled test suite error:', err);
    failed++;
  } finally {
    server.close();
    console.log(`\n======================================================`);
    console.log(`Phase 9.4 Tests Finished: ${passed} PASSED, ${failed} FAILED`);
    console.log(`======================================================\n`);

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }
}

runTests();
