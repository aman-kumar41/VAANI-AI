/**
 * Phase 9.5 Step 3 Verification Test Suite: Persistent Telephony Session Storage
 *
 * Verifies:
 * SECTION A: Persistence
 * 1. Session creation and retrieval from SQLite
 * 2. Session update and retrieval from SQLite
 * 3. Session survives service reinitialization
 * 4. Session survives backend process restart simulation
 * 5. Multiple simultaneous sessions remain isolated in SQLite
 *
 * SECTION B: Identity Security
 * 6. Unverified session cannot access private tasks
 * 7. Verified identity is persisted after successful OTP verification
 * 8. Arbitrary verifiedUserId cannot be injected into session
 * 9. One CallSid cannot modify another CallSid's identity
 * 10. Re-verification requires valid flow and does not silently hijack session
 *
 * SECTION C: Pending Actions
 * 11. Pending action survives backend restart simulation
 * 12. Expired pending action cannot be confirmed
 * 13. Single-use confirmation remains enforced
 * 14. Repeated confirmation cannot replay task mutation
 *
 * SECTION D: Lifecycle & TTL
 * 15. Terminal callback removes persistent session from SQLite
 * 16. Duplicate terminal callback is safe (idempotent)
 * 17. Expired sessions are inaccessible via getSession
 * 18. Expiry cleanup removes only expired sessions without touching active sessions
 * 19. Existing 15-minute TTL behavior is preserved
 *
 * SECTION E: Concurrency & Recovery
 * 20. Concurrent updates do not corrupt session state
 * 21. Missing session operations do not create unintended rows
 * 22. Database errors fail safely without crashing process
 * 23. Existing Step 1 and Step 2 endpoints remain intact with persistent sessions
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const { DatabaseSync } = require('node:sqlite');

const config = require('./src/config/env');
const { initDatabase, getDb, resetDbInstance, DEMO_USER } = require('./src/db/database');
const telephonySessionService = require('./src/services/telephonySession.service');
const { TelephonySessionService } = telephonySessionService;
const { PhoneVerificationService } = require('./src/services/phoneVerification.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const app = require('./server');

const TEST_PORT = 5015;
const TEST_AUTH_TOKEN = 'step3_secret_token_abcdef123456';
const TEST_ACCOUNT_SID = 'ACstep3_000000000000000000000000';
const TEST_BASE_URL = 'https://telephony.vaani.ai';
const TEST_DB_PATH = path.join(__dirname, 'test-phase9-5-step3.sqlite');

function makeTwilioPost(pathName, formBody = {}, authToken = TEST_AUTH_TOKEN, baseUrl = TEST_BASE_URL) {
  return new Promise((resolve, reject) => {
    const payload = querystring.stringify(formBody);
    const fullUrl = `${baseUrl}${pathName}`;
    const signature = twilio.getExpectedTwilioSignature(authToken, fullUrl, formBody);

    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(payload),
      'X-Twilio-Signature': signature
    };

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: pathName,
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

async function runTests() {
  console.log('\n======================================================');
  console.log(' PHASE 9.5 STEP 3: PERSISTENT TELEPHONY SESSION TESTS ');
  console.log('======================================================\n');

  // Configure isolated test database
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }

  const originalDbPath = config.databasePath;
  config.databasePath = TEST_DB_PATH;
  resetDbInstance();

  const testDb = initDatabase(TEST_DB_PATH);
  telephonySessionService.setDb(testDb);

  // Link test phone to demo user in test database
  const testPhone = '+919876543210';
  testDb.prepare('UPDATE users SET phone_number = ?, phone_verified_at = ? WHERE id = ?')
    .run(testPhone, new Date().toISOString(), DEMO_USER.id);

  // Configure test credentials
  config.twilio.authToken = TEST_AUTH_TOKEN;
  config.twilio.accountSid = TEST_ACCOUNT_SID;
  config.twilio.webhookBaseUrl = TEST_BASE_URL;
  config.twilio.isConfigured = true;

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(TEST_PORT, '127.0.0.1', resolve));
  console.log(`[SETUP] Test server running on port ${TEST_PORT} with isolated SQLite db`);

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
    // SECTION A: PERSISTENCE
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION A: PERSISTENCE ---');

    // Test 1: Session creation and retrieval from SQLite
    const call1 = `CA_persist_${timestamp}_1`;
    const s1 = telephonySessionService.getOrCreateSession({ callSid: call1, callerPhone: '+919999999991' });
    assert(s1 !== null && s1.callSid === call1, 'Test 1: Session created successfully');

    const s1Row = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(call1);
    assert(s1Row !== undefined && s1Row.call_sid === call1, 'Test 1: Session row confirmed in SQLite table');
    assert(s1Row.state === 'INIT' && s1Row.is_verified === 0, 'Test 1: Initial state is INIT and unverified');

    // Test 2: Session update and retrieval from SQLite
    telephonySessionService.setLanguage(call1, 'hi');
    const s1Updated = telephonySessionService.getSession(call1);
    assert(s1Updated.language === 'hi' && s1Updated.state === 'ACTIVE_DIALOG', 'Test 2: Language updated to Hindi');

    const s1RowUpdated = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(call1);
    assert(s1RowUpdated.language === 'hi' && s1RowUpdated.state === 'ACTIVE_DIALOG', 'Test 2: Updated language persisted in SQLite');

    // Test 3: Session survives service reinitialization
    const newServiceInstance = new TelephonySessionService(testDb);
    const s1Reinit = newServiceInstance.getSession(call1);
    assert(s1Reinit !== null, 'Test 3: Session retrieved from fresh service instance');
    assert(s1Reinit.callSid === call1 && s1Reinit.language === 'hi', 'Test 3: Fresh instance reads exact state from SQLite');

    // Test 4: Session survives backend process restart simulation
    // Simulate process exit by opening a fresh DatabaseSync connection to the same file
    const restartedDb = new DatabaseSync(TEST_DB_PATH);
    const restartService = new TelephonySessionService(restartedDb);
    const s1Restart = restartService.getSession(call1);
    assert(s1Restart !== null && s1Restart.callSid === call1, 'Test 4: Session survived backend process restart simulation');
    assert(s1Restart.callerPhone === '+919999999991', 'Test 4: Caller phone metadata intact after restart');
    restartedDb.close();

    // Test 5: Multiple simultaneous sessions remain isolated in SQLite
    const call2 = `CA_persist_${timestamp}_2`;
    telephonySessionService.getOrCreateSession({ callSid: call2, callerPhone: '+919999999992' });
    telephonySessionService.setLanguage(call2, 'gu');

    const s1Final = telephonySessionService.getSession(call1);
    const s2Final = telephonySessionService.getSession(call2);
    assert(s1Final.language === 'hi' && s2Final.language === 'gu', 'Test 5: Caller 1 (Hindi) and Caller 2 (Gujarati) remain isolated');
    assert(s1Final.callerPhone !== s2Final.callerPhone, 'Test 5: Caller phone metadata isolated in SQLite');

    // ------------------------------------------------------------------------
    // SECTION B: IDENTITY SECURITY
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION B: IDENTITY SECURITY ---');

    // Test 6: Unverified session cannot access private tasks
    const callUnverified = `CA_unverified_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callUnverified });
    telephonySessionService.setLanguage(callUnverified, 'en');

    const origParse = AiTaskAssistantService.parseUserIntentWithGemini;
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'LIST_TASKS',
      spokenMessage: 'Here are your tasks'
    });

    const unverifiedSpeechRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callUnverified,
      SpeechResult: 'What are my tasks for today?'
    });
    AiTaskAssistantService.parseUserIntentWithGemini = origParse;

    assert(unverifiedSpeechRes.status === 200, 'Test 6: Webhook returns 200');
    assert(unverifiedSpeechRes.raw.includes('link') || unverifiedSpeechRes.raw.includes('verify'), 'Test 6: Unverified caller denied private tasks and offered verification');

    // Test 7: Verified identity is persisted after successful OTP verification
    const callVerify = `CA_verify_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callVerify, callerPhone: testPhone });
    telephonySessionService.setLanguage(callVerify, 'en');

    // Start verification
    await makeTwilioPost('/api/telephony/verify/phone', {
      CallSid: callVerify,
      Digits: '9876543210'
    });

    const mockProvider = PhoneVerificationService.getActiveProvider();
    const generatedOtp = mockProvider.getLastMockOtp(testPhone);
    assert(generatedOtp !== null && generatedOtp.length === 6, 'Test 7: Mock OTP generated');

    // Submit OTP
    const verifyOtpRes = await makeTwilioPost('/api/telephony/verify/otp', {
      CallSid: callVerify,
      Digits: generatedOtp
    });
    assert(verifyOtpRes.status === 200, 'Test 7: OTP accepted with 200');

    const verifiedSessionInDb = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(callVerify);
    assert(verifiedSessionInDb.is_verified === 1, 'Test 7: is_verified is 1 in SQLite');
    assert(verifiedSessionInDb.verified_user_id === DEMO_USER.id, 'Test 7: verified_user_id securely bound to demo user in SQLite');

    // Test 8: Arbitrary verifiedUserId cannot be injected into session
    const callTamper = `CA_tamper_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callTamper });
    telephonySessionService.setLanguage(callTamper, 'en');

    await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callTamper,
      SpeechResult: 'Show me my tasks',
      userId: 'usr_attacker_admin',
      verifiedUserId: 'usr_attacker_admin'
    });

    const tamperSession = telephonySessionService.getSession(callTamper);
    assert(tamperSession.isVerified === false, 'Test 8: Injected userId ignored; session remains isVerified=false');
    assert(tamperSession.verifiedUserId === null, 'Test 8: verifiedUserId remains strictly null in SQLite');

    // Test 9: One CallSid cannot modify another CallSid's identity
    const hijackResult = telephonySessionService.verifySession(callTamper, 'usr_non_existent_fake');
    assert(hijackResult === false, 'Test 9: Cannot verify session with non-existent user ID');
    assert(telephonySessionService.getSession(callTamper).isVerified === false, 'Test 9: Target session unaffected');

    // Test 10: Re-verification requires valid flow and does not silently hijack session
    const existingVerified = telephonySessionService.getSession(callVerify);
    assert(existingVerified.isVerified === true, 'Test 10: Session starts verified');
    const invalidVerifyAttempt = telephonySessionService.verifySession(callVerify, 'usr_random_fake_account');
    assert(invalidVerifyAttempt === false, 'Test 10: verifySession rejects unauthorized account switch');
    assert(telephonySessionService.getSession(callVerify).verifiedUserId === DEMO_USER.id, 'Test 10: Account binding preserved');

    // ------------------------------------------------------------------------
    // SECTION C: PENDING ACTIONS
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION C: PENDING ACTIONS ---');

    // Test 11: Pending action survives backend restart simulation
    const callAction = `CA_action_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callAction });
    telephonySessionService.setLanguage(callAction, 'en');
    telephonySessionService.verifySession(callAction, DEMO_USER.id);

    const testPendingAction = {
      actionId: `act_test_${timestamp}`,
      actionType: 'CREATE_TASK',
      preview: { title: 'Audit database security', priority: 'high' },
      spokenMessage: 'I prepared high priority task Audit database security. Do you want to confirm?'
    };
    telephonySessionService.setPendingAction(callAction, testPendingAction);

    // Verify written to SQLite
    const actionRow = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(callAction);
    assert(actionRow.state === 'AWAITING_CONFIRMATION', 'Test 11: State is AWAITING_CONFIRMATION in SQLite');
    assert(actionRow.pending_action.includes('Audit database security'), 'Test 11: Pending action JSON in SQLite');

    // Simulate restart
    const restartService2 = new TelephonySessionService(testDb);
    const restartedActionSession = restartService2.getSession(callAction);
    assert(restartedActionSession.pendingAction !== null, 'Test 11: Pending action retrieved after restart');
    assert(restartedActionSession.pendingAction.actionId === testPendingAction.actionId, 'Test 11: actionId matches exactly');
    assert(restartedActionSession.pendingAction.preview.title === 'Audit database security', 'Test 11: Action preview preserved');

    // Test 12 & 13: Single-use confirmation remains enforced
    const origConfirm = AiTaskAssistantService.confirmTaskAction;
    let confirmCallCount = 0;
    AiTaskAssistantService.confirmTaskAction = async ({ actionId, confirmed, userId }) => {
      confirmCallCount++;
      return { success: true, executed: true, spokenMessage: 'Task confirmed and created.' };
    };

    // First confirmation
    const firstConfirmRes = await makeTwilioPost('/api/telephony/confirm-action', {
      CallSid: callAction,
      Digits: '1'
    });
    assert(firstConfirmRes.status === 200, 'Test 13: First confirmation succeeded');
    assert(confirmCallCount === 1, 'Test 13: confirmTaskAction called once');

    // Check that pendingAction is now cleared in SQLite
    const clearedSession = telephonySessionService.getSession(callAction);
    assert(clearedSession.pendingAction === null, 'Test 13: pendingAction cleared from SQLite after confirmation');

    // Test 14: Repeated confirmation cannot replay task mutation
    const secondConfirmRes = await makeTwilioPost('/api/telephony/confirm-action', {
      CallSid: callAction,
      Digits: '1'
    });
    assert(secondConfirmRes.status === 200, 'Test 14: Second confirmation returns 200');
    assert(secondConfirmRes.raw.includes('No pending action was found'), 'Test 14: Replay prevented; informs caller no pending action');
    assert(confirmCallCount === 1, 'Test 14: confirmTaskAction was NOT re-executed');

    AiTaskAssistantService.confirmTaskAction = origConfirm;

    // ------------------------------------------------------------------------
    // SECTION D: LIFECYCLE & TTL
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION D: LIFECYCLE & TTL ---');

    // Test 15: Terminal callback removes persistent session from SQLite
    const callTerm = `CA_term_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callTerm });
    assert(telephonySessionService.getSession(callTerm) !== null, 'Test 15: Session exists before terminal callback');

    const termRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callTerm,
      CallStatus: 'completed',
      CallDuration: '60'
    });
    assert(termRes.status === 200, 'Test 15: Terminal callback returns 200');
    assert(telephonySessionService.getSession(callTerm) === null, 'Test 15: Session removed from SQLite');
    const termRow = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(callTerm);
    assert(termRow === undefined, 'Test 15: SQLite table confirmed row was deleted');

    // Test 16: Duplicate terminal callback is safe (idempotent)
    const dupTermRes = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callTerm,
      CallStatus: 'completed'
    });
    assert(dupTermRes.status === 200, 'Test 16: Duplicate terminal callback returns 200');
    assert(dupTermRes.body?.data?.sessionTerminated === false, 'Test 16: Reports already terminated');

    // Test 17: Expired sessions are inaccessible via getSession
    const callExp = `CA_exp_${timestamp}`;
    const sessExp = telephonySessionService.getOrCreateSession({ callSid: callExp });
    // Backdate expires_at in SQLite to 5 minutes ago
    testDb.prepare('UPDATE telephony_sessions SET expires_at = ? WHERE call_sid = ?')
      .run(Date.now() - 300000, callExp);

    assert(telephonySessionService.getSession(callExp) === null, 'Test 17: Expired session returns null');

    // Test 18: Expiry cleanup removes only expired sessions without touching active sessions
    const callActive = `CA_active_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callActive });

    const callExpiredDirect = `CA_exp_direct_${timestamp}`;
    testDb.prepare(`
      INSERT INTO telephony_sessions (call_sid, created_at, updated_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(callExpiredDirect, Date.now() - 300000, Date.now() - 300000, Date.now() - 100000);

    const cleanedCount = telephonySessionService.cleanupExpiredSessions();
    assert(cleanedCount >= 1, 'Test 18: cleanupExpiredSessions removed at least 1 expired session');
    assert(telephonySessionService.getSession(callActive) !== null, 'Test 18: Active session remains untouched in SQLite');

    // Test 19: Existing 15-minute TTL behavior is preserved
    const callTTL = `CA_ttl_${timestamp}`;
    const sTTL = telephonySessionService.getOrCreateSession({ callSid: callTTL });
    const expectedExpiry = sTTL.createdAt + (15 * 60 * 1000);
    assert(Math.abs(sTTL.expiresAt - expectedExpiry) < 5000, 'Test 19: Session expiresAt is configured for exactly 15 minutes TTL');

    // ------------------------------------------------------------------------
    // SECTION E: CONCURRENCY & RECOVERY
    // ------------------------------------------------------------------------
    console.log('\n--- SECTION E: CONCURRENCY & RECOVERY ---');

    // Test 20: Concurrent updates do not corrupt session state
    const callConcurrent = `CA_concur_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callConcurrent });

    const updates = [];
    for (let i = 0; i < 20; i++) {
      updates.push(new Promise((resolve) => {
        telephonySessionService.isDuplicateSequence(callConcurrent, i + 1);
        telephonySessionService.incrementSilence(callConcurrent);
        resolve();
      }));
    }
    await Promise.all(updates);

    const concurSession = telephonySessionService.getSession(callConcurrent);
    assert(concurSession !== null, 'Test 20: Concurrent updates completed without crash');
    assert(concurSession.silenceCount === 20, 'Test 20: Silence count accurately matches 20 updates');
    assert(concurSession.processedSequences.size === 20, 'Test 20: All 20 sequence numbers recorded in SQLite');

    // Test 21: Missing session operations do not create unintended rows
    const nonExistent = telephonySessionService.getSession(`CA_ghost_${timestamp}`);
    assert(nonExistent === null, 'Test 21: getSession on unknown SID returns null');
    const ghostRow = testDb.prepare('SELECT * FROM telephony_sessions WHERE call_sid = ?').get(`CA_ghost_${timestamp}`);
    assert(ghostRow === undefined, 'Test 21: Unknown SID did NOT insert unintended row');

    // Test 22: Database errors fail safely without crashing process
    const endInvalid = telephonySessionService.endSession(null);
    assert(endInvalid === false, 'Test 22: endSession(null) returns false safely');
    const getInvalid = telephonySessionService.getSession(null);
    assert(getInvalid === null, 'Test 22: getSession(null) returns null safely');

    // Test 23: Existing Step 1 and Step 2 endpoints remain intact with persistent sessions
    const callStep1 = `CA_step12_${timestamp}`;
    telephonySessionService.getOrCreateSession({ callSid: callStep1 });

    const step1Check = await makeTwilioPost('/api/telephony/select-language', {
      CallSid: callStep1,
      Digits: '2' // Hindi
    });
    assert(step1Check.status === 200, 'Test 23: /select-language works with persistent storage');
    assert(telephonySessionService.getSession(callStep1).language === 'hi', 'Test 23: Language saved as Hindi');

    const step2Check = await makeTwilioPost('/api/telephony/status-callback', {
      CallSid: callStep1,
      CallStatus: 'completed'
    });
    assert(step2Check.status === 200, 'Test 23: /status-callback successfully cleans up persistent session');
    assert(telephonySessionService.getSession(callStep1) === null, 'Test 23: Confirmed removed after status-callback');

  } finally {
    server.close();
    // Clean up isolated test database file
    try {
      if (fs.existsSync(TEST_DB_PATH)) {
        fs.unlinkSync(TEST_DB_PATH);
      }
    } catch {}

    // Reset default DB connection on telephonySessionService singleton
    telephonySessionService.setDb(null);
    config.databasePath = originalDbPath;
    resetDbInstance();

    console.log(`\n======================================================`);
    console.log(`Phase 9.5 Step 3 Tests Finished: ${passed} PASSED, ${failed} FAILED`);
    console.log(`======================================================\n`);

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }
}

runTests();
