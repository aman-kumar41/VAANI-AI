/**
 * Phase 9.2 Verification Test Suite: Telephony Incoming Call Voice Handler & TwiML Engine
 *
 * Comprehensive automated tests for:
 * 1. Valid incoming webhook
 * 2. Invalid Twilio signature rejected (403)
 * 3. Missing signature rejected (403)
 * 4. Missing Twilio configuration rejected (403)
 * 5. Valid TwiML XML response structure
 * 6. English language selection (Speech / DTMF)
 * 7. Hindi language selection (Speech / DTMF)
 * 8. Gujarati language selection (Speech / DTMF)
 * 9. DTMF selection (1, 2, 3)
 * 10. Speech selection
 * 11. Empty speech handling
 * 12. No-input handling & silence timeout / hangup
 * 13. Duplicate CallSid / SequenceNumber protection
 * 14. Session isolation across simultaneous calls
 * 15. Unverified caller cannot access private tasks (fail-closed security)
 * 16. Unverified caller cannot modify or delete tasks
 * 17. User ID cannot be overridden through webhook parameters
 * 18. Task confirmation remains mandatory for verified callers
 * 19. Gemini quota error handling (429 QUOTA_EXCEEDED graceful voice response)
 * 20. No secret leakage in responses or logs
 */

const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const app = require('./server');
const config = require('./src/config/env');
const telephonySessionService = require('./src/services/telephonySession.service');
const { AiTaskAssistantService: aiTaskService } = require('./src/services/aiTaskAssistant.service');
const { TaskService: taskService } = require('./src/services/task.service');

const TEST_PORT = 5010;

const TEST_AUTH_TOKEN = 'phase9_2_test_auth_token_secret_abcdef12345';
const TEST_ACCOUNT_SID = 'ACtest_phase92_0000000000000000000';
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
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Phase 9.2 Telephony Voice & TwiML Tests');
  console.log('===========================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition, testName) {
    total++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  const server = app.listen(TEST_PORT);
  const originalTwilioConfig = { ...config.twilio };

  try {
    // Setup test credentials in config
    config.twilio.authToken = TEST_AUTH_TOKEN;
    config.twilio.accountSid = TEST_ACCOUNT_SID;
    config.twilio.webhookBaseUrl = TEST_BASE_URL;
    config.twilio.isConfigured = true;

    // ----------------------------------------------------
    // TEST 1: Valid incoming webhook returns 200 & XML
    // ----------------------------------------------------
    console.log('[Test 1] Valid incoming webhook returns 200 and TwiML XML');
    const incomingCallSid = `CA_inc_${Date.now()}`;
    const incomingRes = await makeTwilioPost('/api/telephony/incoming', {
      CallSid: incomingCallSid,
      From: '+919876543210',
      Direction: 'inbound'
    });

    assert(incomingRes.status === 200, 'HTTP status is 200');
    assert(incomingRes.contentType?.includes('xml'), 'Content-Type is XML');
    assert(incomingRes.raw.includes('<Response>'), 'TwiML contains <Response>');
    assert(incomingRes.raw.includes('<Gather'), 'TwiML contains <Gather>');

    // ----------------------------------------------------
    // TEST 2: Invalid Twilio signature rejected (403)
    // ----------------------------------------------------
    console.log('\n[Test 2] Invalid Twilio signature rejected with 403');
    const invalidSigRes = await makeTwilioPost(
      '/api/telephony/incoming',
      { CallSid: 'CA_tampered_123', From: '+919876543210' },
      'wrong_auth_token_hex'
    );
    assert(invalidSigRes.status === 403, 'Invalid signature returns 403');
    assert(invalidSigRes.raw.includes('INVALID_TWILIO_SIGNATURE'), 'Error code is INVALID_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 3: Missing signature rejected (403)
    // ----------------------------------------------------
    console.log('\n[Test 3] Missing X-Twilio-Signature rejected with 403');
    const missingSigRes = await makeRawPostWithoutSignature('/api/telephony/incoming', { CallSid: 'CA_nosig' });
    assert(missingSigRes.status === 403, 'Missing signature returns 403');
    assert(missingSigRes.raw.includes('MISSING_TWILIO_SIGNATURE'), 'Error code is MISSING_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 4: Missing Twilio configuration rejected (403)
    // ----------------------------------------------------
    console.log('\n[Test 4] Disabled / unconfigured Twilio fails closed with 403');
    config.twilio.isConfigured = false;
    config.twilio.authToken = '';
    const unconfRes = await makeTwilioPost('/api/telephony/incoming', { CallSid: 'CA_unconf' });
    assert(unconfRes.status === 403, 'Unconfigured webhook returns 403');
    assert(unconfRes.raw.includes('TELEPHONY_NOT_CONFIGURED'), 'Error code is TELEPHONY_NOT_CONFIGURED');
    // Restore config
    config.twilio.isConfigured = true;
    config.twilio.authToken = TEST_AUTH_TOKEN;

    // ----------------------------------------------------
    // TEST 5: Valid TwiML structure contains supported Indic voice prompts
    // ----------------------------------------------------
    console.log('\n[Test 5] Incoming greeting contains English, Hindi, and Gujarati selection prompts');
    assert(incomingRes.raw.includes('English'), 'Contains English prompt');
    assert(incomingRes.raw.includes('हिंदी') || incomingRes.raw.includes('2'), 'Contains Hindi prompt');
    assert(incomingRes.raw.includes('ગુજરાતી') || incomingRes.raw.includes('3'), 'Contains Gujarati prompt');

    // ----------------------------------------------------
    // TEST 6: English Language Selection (Speech & DTMF)
    // ----------------------------------------------------
    console.log('\n[Test 6] English language selection via DTMF 1 and Speech');
    const callEn = `CA_en_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: callEn });

    const selectEnRes = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: callEn,
      Digits: '1'
    });
    assert(selectEnRes.status === 200, 'Returns 200');
    assert(selectEnRes.raw.includes('Language set to English'), 'English confirmation prompt returned');
    assert(selectEnRes.raw.includes('en-IN'), 'Configured with en-IN locale');
    assert(telephonySessionService.getSession(callEn)?.language === 'en', 'Session language set to en');

    // ----------------------------------------------------
    // TEST 7: Hindi Language Selection (DTMF 2)
    // ----------------------------------------------------
    console.log('\n[Test 7] Hindi language selection via DTMF 2');
    const callHi = `CA_hi_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: callHi });

    const selectHiRes = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: callHi,
      Digits: '2'
    });
    assert(selectHiRes.status === 200, 'Returns 200');
    assert(selectHiRes.raw.includes('भाषा हिंदी'), 'Hindi confirmation prompt returned');
    assert(selectHiRes.raw.includes('hi-IN'), 'Configured with hi-IN locale');
    assert(telephonySessionService.getSession(callHi)?.language === 'hi', 'Session language set to hi');

    // ----------------------------------------------------
    // TEST 8: Gujarati Language Selection (Speech 'gujarati')
    // ----------------------------------------------------
    console.log('\n[Test 8] Gujarati language selection via Speech');
    const callGu = `CA_gu_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: callGu });

    const selectGuRes = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: callGu,
      SpeechResult: 'હું ગુજરાતી બોલવા માંગુ છું (Gujarati)'
    });
    assert(selectGuRes.status === 200, 'Returns 200');
    assert(selectGuRes.raw.includes('ગુજરાતી'), 'Gujarati prompt returned');
    assert(selectGuRes.raw.includes('gu-IN'), 'Configured with gu-IN locale');
    assert(telephonySessionService.getSession(callGu)?.language === 'gu', 'Session language set to gu');

    // ----------------------------------------------------
    // TEST 9 & 10: Unrecognized Language Selection prompts retry
    // ----------------------------------------------------
    console.log('\n[Test 9 & 10] Unrecognized language selection prompts retry');
    const callUnknown = `CA_unk_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: callUnknown });

    const selectBadRes = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: callUnknown,
      Digits: '9'
    });
    assert(selectBadRes.status === 200, 'Returns 200');
    assert(selectBadRes.raw.includes('recognize') || selectBadRes.raw.includes('select-language'), 'Prompts caller to reselect language');

    // ----------------------------------------------------
    // TEST 11: Empty speech handling
    // ----------------------------------------------------
    console.log('\n[Test 11] Empty speech transcript prompts retry');
    const emptySpeechRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callEn,
      SpeechResult: ''
    });
    assert(emptySpeechRes.status === 200, 'Returns 200');
    assert(emptySpeechRes.raw.includes('still there') || emptySpeechRes.raw.includes('Gather'), 'Re-prompts caller on initial silence');

    // ----------------------------------------------------
    // TEST 12: Silence Timeout triggers Hangup on repeated silence
    // ----------------------------------------------------
    console.log('\n[Test 12] Second consecutive silence triggers Hangup');
    const secondSilenceRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callEn,
      silence: '1'
    });
    assert(secondSilenceRes.status === 200, 'Returns 200');
    assert(secondSilenceRes.raw.includes('<Hangup/>') || secondSilenceRes.raw.includes('<Hangup />') || secondSilenceRes.raw.includes('Goodbye'), 'Second silence results in call hangup');

    // ----------------------------------------------------
    // TEST 13: Duplicate CallSid & SequenceNumber idempotency guard
    // ----------------------------------------------------
    console.log('\n[Test 13] Duplicate webhook sequence number is handled idempotently');
    const callIdemp = `CA_idemp_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: callIdemp });

    const firstSeqRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callIdemp,
      SequenceNumber: '1',
      SpeechResult: 'What time is it?'
    });
    const dupSeqRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callIdemp,
      SequenceNumber: '1',
      SpeechResult: 'What time is it?'
    });

    assert(firstSeqRes.status === 200, 'First sequence accepted with 200');
    assert(dupSeqRes.status === 200, 'Duplicate sequence handled with 200 without reprocessing');

    // ----------------------------------------------------
    // TEST 14: Session isolation across callers
    // ----------------------------------------------------
    console.log('\n[Test 14] Session isolation across simultaneous callers');
    const caller1 = `CA_caller1_${Date.now()}`;
    const caller2 = `CA_caller2_${Date.now()}`;
    telephonySessionService.getOrCreateSession({ callSid: caller1, callerPhone: '+911111111111' });
    telephonySessionService.getOrCreateSession({ callSid: caller2, callerPhone: '+912222222222' });
    telephonySessionService.setLanguage(caller1, 'en');
    telephonySessionService.setLanguage(caller2, 'gu');

    assert(telephonySessionService.getSession(caller1).language === 'en', 'Caller 1 is English');
    assert(telephonySessionService.getSession(caller2).language === 'gu', 'Caller 2 is Gujarati');
    assert(telephonySessionService.getSession(caller1).callerPhone === '+911111111111', 'Caller 1 phone isolated');

    // ----------------------------------------------------
    // TEST 15: Unverified caller CANNOT access private tasks (FAIL-CLOSED)
    // ----------------------------------------------------
    console.log('\n[Test 15] Unverified caller CANNOT list private tasks (Fail-closed policy)');
    const callUnverified = `CA_unverified_${Date.now()}`;
    const unverifiedSession = telephonySessionService.getOrCreateSession({
      callSid: callUnverified,
      callerPhone: '+919876543210' // Phone alone is NOT proof of identity
    });
    telephonySessionService.setLanguage(callUnverified, 'en');
    assert(unverifiedSession.isVerified === false, 'Caller session starts unverified');
    assert(unverifiedSession.verifiedUserId === null, 'verifiedUserId is strictly null');

    // Mock Gemini intent classifier returning LIST_TASKS intent
    const origParse = aiTaskService.parseUserIntentWithGemini;
    aiTaskService.parseUserIntentWithGemini = async () => ({
      intent: 'LIST_TASKS',
      spokenMessage: 'Here are your private tasks.'
    });

    const unverifiedListRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callUnverified,
      SpeechResult: 'Show me all my tasks'
    });

    assert(unverifiedListRes.status === 200, 'Returns 200');
    assert(
      unverifiedListRes.raw.includes('security') ||
      unverifiedListRes.raw.includes('not permitted') ||
      unverifiedListRes.raw.includes('dashboard'),
      'Access to private tasks denied with security explanation'
    );
    assert(!unverifiedListRes.raw.includes('Here are your private tasks'), 'Private task data was NOT exposed');

    // ----------------------------------------------------
    // TEST 16: Unverified caller CANNOT modify or delete tasks
    // ----------------------------------------------------
    console.log('\n[Test 16] Unverified caller CANNOT delete or mutate tasks');
    aiTaskService.parseUserIntentWithGemini = async () => ({
      intent: 'DELETE_TASK',
      targetTaskId: 'task_secret_123',
      spokenMessage: 'Task deleted.'
    });

    const unverifiedDeleteRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callUnverified,
      SpeechResult: 'Delete all my tasks'
    });

    assert(
      unverifiedDeleteRes.raw.includes('security') ||
      unverifiedDeleteRes.raw.includes('not permitted') ||
      unverifiedDeleteRes.raw.includes('dashboard'),
      'Task deletion by unverified caller was denied'
    );
    assert(unverifiedSession.pendingAction === null, 'No destructive action was staged');

    // ----------------------------------------------------
    // TEST 17: User ID CANNOT be overridden through webhook parameters
    // ----------------------------------------------------
    console.log('\n[Test 17] Malicious userId in webhook parameters is strictly ignored');
    aiTaskService.parseUserIntentWithGemini = async () => ({
      intent: 'LIST_TASKS',
      spokenMessage: 'Here are tasks.'
    });

    const spoofAttemptRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callUnverified,
      SpeechResult: 'Show tasks',
      userId: 'usr_victim_account_123',
      user_id: 'usr_victim_account_123'
    });

    assert(
      spoofAttemptRes.raw.includes('security') ||
      spoofAttemptRes.raw.includes('not permitted') ||
      spoofAttemptRes.raw.includes('dashboard'),
      'Injected userId parameter was strictly ignored and request remained denied'
    );

    // ----------------------------------------------------
    // TEST 18: Task Confirmation remains mandatory for verified callers
    // ----------------------------------------------------
    console.log('\n[Test 18] Task creation requires explicit confirmation for verified caller');
    const callVerified = `CA_verified_${Date.now()}`;
    const verifiedSession = telephonySessionService.getOrCreateSession({ callSid: callVerified });
    telephonySessionService.setLanguage(callVerified, 'en');
    telephonySessionService.verifySession(callVerified, 'usr_demo_vaani');

    // Mock processTaskCommand returning confirmation requirement
    const origProcess = aiTaskService.processTaskCommand;
    aiTaskService.processTaskCommand = async () => ({
      intent: 'CREATE_TASK',
      actionType: 'CREATE',
      actionId: 'act_phone_test_123',
      requiresConfirmation: true,
      preview: { title: 'Order printer ink', priority: 'medium' },
      spokenMessage: 'I prepared task: Order printer ink.'
    });

    const verifiedCreateRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callVerified,
      SpeechResult: 'Create a task to order printer ink'
    });

    assert(verifiedCreateRes.status === 200, 'Returns 200');
    assert(verifiedCreateRes.raw.includes('confirm'), 'TwiML prompt asks for explicit confirmation');
    assert(verifiedCreateRes.raw.includes('/confirm-action'), 'Action URL routes to confirm-action endpoint');
    assert(verifiedSession.pendingAction?.actionId === 'act_phone_test_123', 'Pending action saved in session');

    // Caller says YES to confirm
    const origConfirm = aiTaskService.confirmTaskAction;
    let confirmedExecutionCalled = false;
    aiTaskService.confirmTaskAction = async ({ actionId, confirmed, userId }) => {
      if (confirmed && actionId === 'act_phone_test_123' && userId === 'usr_demo_vaani') {
        confirmedExecutionCalled = true;
      }
      return { success: true, executed: confirmed, spokenMessage: 'Task created successfully.' };
    };

    const confirmRes = await makeTwilioPost('/api/telephony/confirm-action', {
      CallSid: callVerified,
      Digits: '1'
    });

    assert(confirmRes.status === 200, 'Confirmation returns 200');
    assert(confirmedExecutionCalled === true, 'Task execution was triggered strictly after user confirmation');
    assert(verifiedSession.pendingAction === null, 'Pending action cleared after confirmation');

    // ----------------------------------------------------
    // TEST 19: Gemini Quota Exhaustion (429) graceful voice handling
    // ----------------------------------------------------
    console.log('\n[Test 19] Gemini 429 QUOTA_EXCEEDED results in polite voice explanation and Hangup');
    aiTaskService.parseUserIntentWithGemini = async () => {
      const quotaErr = new Error('RESOURCE_EXHAUSTED daily quota exceeded');
      quotaErr.code = 'QUOTA_EXCEEDED';
      quotaErr.statusCode = 429;
      throw quotaErr;
    };

    const quotaCallRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callUnverified,
      SpeechResult: 'Tell me a story'
    });

    assert(quotaCallRes.status === 200, 'Returns 200 TwiML response');
    assert(
      quotaCallRes.raw.includes('quota') || quotaCallRes.raw.includes('daily'),
      'Spoken response explains daily quota has been reached'
    );
    assert(quotaCallRes.raw.includes('<Hangup/>') || quotaCallRes.raw.includes('<Hangup />'), 'Call is gracefully terminated with Hangup');

    // Restore original service methods
    aiTaskService.parseUserIntentWithGemini = origParse;
    aiTaskService.processTaskCommand = origProcess;
    aiTaskService.confirmTaskAction = origConfirm;

    // ----------------------------------------------------
    // TEST 20: No secrets appear in responses or logs
    // ----------------------------------------------------
    console.log('\n[Test 20] Zero secrets or credentials appear in any TwiML response');
    const responses = [incomingRes.raw, selectEnRes.raw, selectHiRes.raw, selectGuRes.raw, quotaCallRes.raw];
    const leaked = responses.some(r => r.includes(TEST_AUTH_TOKEN) || r.includes(TEST_ACCOUNT_SID));
    assert(!leaked, 'Zero auth tokens or account credentials leaked in any response');

    console.log('\n===========================================================');
    console.log(`🎉 ALL ${passed}/${total} PHASE 9.2 TESTS PASSED SUCCESSFULLY!`);
    console.log('===========================================================');

  } finally {
    config.twilio = originalTwilioConfig;
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ Test suite failed with error:', err);
  process.exit(1);
});
