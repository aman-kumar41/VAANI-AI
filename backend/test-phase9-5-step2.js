/**
 * Phase 9.5 Step 2 Verification Test Suite: Telephony Lifecycle Completion
 *
 * Verifies:
 * 1. Valid signed terminal callback returns 200
 * 2. 'completed' status cleans up matching session
 * 3. 'canceled' status cleans up matching session
 * 4. 'failed' status cleans up matching session
 * 5. 'busy' status cleans up matching session
 * 6. 'no-answer' status cleans up matching session
 * 7. 'in-progress' status does NOT delete session
 * 8. 'ringing' status does NOT delete session
 * 9. Invalid Twilio signature returns 403
 * 10. Missing CallSid rejected with 400
 * 11. Missing CallStatus rejected with 400
 * 12. Repeated terminal callback is safe (idempotent)
 * 13. Unknown CallSid does not create a session
 * 14. Callback for CallSid A cannot affect CallSid B session
 * 15. Forged userId / verifiedUserId in body cannot alter session state
 * 16. Existing TTL session expiration continues to work
 * 17. Existing telephony routes preserve signature verification and functionality
 */

const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const app = require('./server');
const config = require('./src/config/env');
const telephonySessionService = require('./src/services/telephonySession.service');

const TEST_PORT = 5014;
const TEST_AUTH_TOKEN = 'phase9_5_step2_test_auth_secret_xyz123';
const TEST_ACCOUNT_SID = 'ACtest_phase95_step2_000000000000';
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
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: json,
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
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, body: json, raw: data });
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   PHASE 9.5 STEP 2: TELEPHONY LIFECYCLE TEST SUITE   ');
  console.log('======================================================\n');

  // Configure test credentials
  config.twilio.authToken = TEST_AUTH_TOKEN;
  config.twilio.accountSid = TEST_ACCOUNT_SID;
  config.twilio.webhookBaseUrl = TEST_BASE_URL;
  config.twilio.isConfigured = true;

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
    const timestamp = Date.now();

    // ------------------------------------------------------------------------
    // SECTION 1: TERMINAL STATUS CLEANUP
    // ------------------------------------------------------------------------
    console.log('--- SECTION 1: TERMINAL STATUS CALLBACK CLEANUP ---');

    // Test 1 & 2: 'completed' status cleans up session
    const callCompleted = `CA_completed_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callCompleted });
    assert(telephonySessionService.getSession(callCompleted) !== null, 'Session created for callCompleted');

    const completedRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callCompleted,
      CallStatus: 'completed',
      CallDuration: '45'
    });
    assert(completedRes.status === 200, 'Test 1: Terminal callback returns HTTP 200');
    assert(completedRes.body?.data?.sessionTerminated === true, 'Test 1: Callback reports sessionTerminated=true');
    assert(telephonySessionService.getSession(callCompleted) === null, 'Test 2: completed status successfully deleted session');

    // Test 3: 'canceled' status cleans up session
    const callCanceled = `CA_canceled_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callCanceled });
    const canceledRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callCanceled,
      CallStatus: 'canceled'
    });
    assert(canceledRes.status === 200 && telephonySessionService.getSession(callCanceled) === null, 'Test 3: canceled status cleans up session');

    // Test 4: 'failed' status cleans up session
    const callFailed = `CA_failed_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callFailed });
    const failedRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callFailed,
      CallStatus: 'failed'
    });
    assert(failedRes.status === 200 && telephonySessionService.getSession(callFailed) === null, 'Test 4: failed status cleans up session');

    // Test 5: 'busy' status cleans up session
    const callBusy = `CA_busy_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callBusy });
    const busyRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callBusy,
      CallStatus: 'busy'
    });
    assert(busyRes.status === 200 && telephonySessionService.getSession(callBusy) === null, 'Test 5: busy status cleans up session');

    // Test 6: 'no-answer' status cleans up session
    const callNoAnswer = `CA_noans_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callNoAnswer });
    const noAnswerRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callNoAnswer,
      CallStatus: 'no-answer'
    });
    assert(noAnswerRes.status === 200 && telephonySessionService.getSession(callNoAnswer) === null, 'Test 6: no-answer status cleans up session');

    // ------------------------------------------------------------------------
    // SECTION 2: NON-TERMINAL STATUSES PRESERVE SESSIONS
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION 2: NON-TERMINAL STATUSES PRESERVE SESSIONS ---');

    // Test 7: 'in-progress' status does NOT delete session
    const callInProgress = `CA_inprog_${timestamp}`;
    const sessProg = telephonySessionService.getOrCreateSession({ callSid: callInProgress });
    sessProg.language = 'hi';

    const inProgRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callInProgress,
      CallStatus: 'in-progress'
    });
    assert(inProgRes.status === 200, 'Test 7: in-progress callback returns HTTP 200');
    assert(inProgRes.body?.data?.sessionTerminated === false, 'Test 7: in-progress reports sessionTerminated=false');
    assert(telephonySessionService.getSession(callInProgress) !== null, 'Test 7: in-progress preserves active session');
    assert(telephonySessionService.getSession(callInProgress)?.language === 'hi', 'Test 7: session properties remain intact');

    // Test 8: 'ringing' status does NOT delete session
    const callRinging = `CA_ringing_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callRinging });
    const ringingRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callRinging,
      CallStatus: 'ringing'
    });
    assert(ringingRes.status === 200 && ringingRes.body?.data?.sessionTerminated === false, 'Test 8: ringing status returns 200');
    assert(telephonySessionService.getSession(callRinging) !== null, 'Test 8: ringing status preserves active session');

    // Clean up
    telephonySessionService.endSession(callInProgress);
    telephonySessionService.endSession(callRinging);

    // ------------------------------------------------------------------------
    // SECTION 3: SIGNATURE & PARAMETER VALIDATION
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION 3: SIGNATURE & PARAMETER VALIDATION ---');

    // Test 9: Invalid signature returns 403
    const invalidSigRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: 'CA_invalid_sig',
      CallStatus: 'completed'
    }, 'invalid_token_secret');
    assert(invalidSigRes.status === 403, 'Test 9: Invalid Twilio signature returns 403');

    // Test 10: Missing CallSid rejected with 400
    const missingSidRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallStatus: 'completed'
    });
    assert(missingSidRes.status === 400 && missingSidRes.body?.error?.code === 'INVALID_CALL_SID', 'Test 10: Missing CallSid rejected with 400 INVALID_CALL_SID');

    // Test 11: Missing CallStatus rejected with 400
    const missingStatusRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: 'CA_valid_sid_12345'
    });
    assert(missingStatusRes.status === 400 && missingStatusRes.body?.error?.code === 'INVALID_CALL_STATUS', 'Test 11: Missing CallStatus rejected with 400 INVALID_CALL_STATUS');

    // ------------------------------------------------------------------------
    // SECTION 4: IDEMPOTENCY & ISOLATION
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION 4: IDEMPOTENCY & ISOLATION ---');

    // Test 12: Repeated terminal callback is safe (idempotent)
    const callRepeat = `CA_repeat_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callRepeat });
    const firstCall = await makeTwilioPost('/api/telephony/status-callback', { CallSid: callRepeat, CallStatus: 'completed' });
    const secondCall = await makeTwilioPost('/api/telephony/status-callback', { CallSid: callRepeat, CallStatus: 'completed' });
    assert(firstCall.status === 200 && secondCall.status === 200, 'Test 12: Repeated status callbacks return 200');
    assert(secondCall.body?.data?.sessionTerminated === false, 'Test 12: Repeated callback gracefully reports session was already terminated');

    // Test 13: Unknown CallSid does not create a session
    const callUnknown = `CA_never_seen_${timestamp}`;
    const unknownRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callUnknown,
      CallStatus: 'completed'
    });
    assert(unknownRes.status === 200, 'Test 13: Unknown CallSid status callback returns 200');
    assert(telephonySessionService.getSession(callUnknown) === null, 'Test 13: Unknown CallSid does NOT create a new session');

    // Test 14: Callback for CallSid A cannot affect CallSid B
    const callA = `CA_isolate_a_${timestamp}`;
    const callB = `CA_isolate_b_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callA });
    const sessB = telephonySessionService.getOrCreateSession({ callSid: callB });
    sessB.language = 'gu';

    await makeTwilioPost('/api/telephony/status-callback', { CallSid: callA, CallStatus: 'completed' });
    assert(telephonySessionService.getSession(callA) === null, 'Test 14: Call A session deleted');
    assert(telephonySessionService.getSession(callB) !== null, 'Test 14: Call B session completely unaffected');
    assert(telephonySessionService.getSession(callB)?.language === 'gu', 'Test 14: Call B properties intact');
    telephonySessionService.endSession(callB);

    // Test 15: Forged userId or verifiedUserId in body cannot alter session state
    const callForged = `CA_forged_${timestamp}`;
    const sessForged = telephonySessionService.getOrCreateSession({ callSid: callForged });
    assert(sessForged.isVerified === false && sessForged.verifiedUserId === null, 'Session starts unverified');

    await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callForged,
      CallStatus: 'in-progress',
      userId: 'usr_malicious_attacker_999',
      verifiedUserId: 'usr_malicious_attacker_999'
    });
    const afterForged = telephonySessionService.getSession(callForged);
    assert(afterForged.isVerified === false, 'Test 15: Forged callback parameter cannot set isVerified');
    assert(afterForged.verifiedUserId === null, 'Test 15: Forged callback parameter cannot set verifiedUserId');
    telephonySessionService.endSession(callForged);

    // ------------------------------------------------------------------------
    // SECTION 5: TTL EXPIRY & INTEGRATION COMPATIBILITY
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION 5: TTL EXPIRY & INTEGRATION COMPATIBILITY ---');

    // Test 16: Existing TTL expiration cleanup still works
    const callExpired = `CA_expired_${timestamp}`;
    const sessExp = telephonySessionService.getOrCreateSession({ callSid: callExpired });
    // Backdate session by 20 minutes (exceeding 15 min TTL)
    sessExp.updatedAt = Date.now() - (20 * 60 * 1000);
    telephonySessionService.cleanupExpiredSessions();
    assert(telephonySessionService.getSession(callExpired) === null, 'Test 16: 15-minute TTL cleanup removes expired sessions');

    // Test 17: Existing telephony endpoints preserve signature validation
    const unauthWebhook = await makeRawPostWithoutSignature('/api/telephony/status-callback', {
      CallSid: 'CA_no_sig_test',
      CallStatus: 'completed'
    });
    assert(unauthWebhook.status === 403, 'Test 17: status-callback enforces signature verification without header');

    const incomingNoSig = await makeRawPostWithoutSignature('/api/telephony/incoming', {
      CallSid: 'CA_no_sig_incoming'
    });
    assert(incomingNoSig.status === 403, 'Test 17: incoming endpoint still enforces signature verification');

  } finally {
    server.close();
    console.log(`\n======================================================`);
    console.log(`Phase 9.5 Step 2 Tests Finished: ${passed} PASSED, ${failed} FAILED`);
    console.log(`======================================================\n`);

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }
}

runTests();
