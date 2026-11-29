/**
 * Phase 9.3 Verification Test Suite: Secure Phone Verification & Account Linking
 *
 * Comprehensive automated tests for:
 * 1. POST /api/auth/phone/enroll without auth -> 401
 * 2. POST /api/auth/phone/enroll with invalid phone formats -> 400
 * 3. POST /api/auth/phone/enroll with valid auth -> creates challenge & dispatches mock OTP
 * 4. POST /api/auth/phone/enroll 60s cooldown rate-limiting -> 429
 * 5. POST /api/auth/phone/verify without auth -> 401
 * 6. POST /api/auth/phone/verify invalid OTP format -> 400
 * 7. POST /api/auth/phone/verify wrong OTP -> 400 (decrements attempts)
 * 8. POST /api/auth/phone/verify max attempts exceeded -> 429
 * 9. POST /api/auth/phone/verify correct OTP -> links phone to user account
 * 10. GET /api/auth/me returns phoneNumber and phoneVerifiedAt
 * 11. Second user cannot link already-verified phone -> 409 Conflict
 * 12. Single-use OTP: reused OTP rejected
 * 13. DELETE /api/auth/phone unlinks phone from account
 * 14. In-call /api/telephony/verify/start rejected without Twilio signature -> 403
 * 15. In-call /api/telephony/verify/start returns TwiML Gather for phone DTMF
 * 16. In-call /api/telephony/verify/phone creates challenge and returns TwiML Gather for OTP
 * 17. In-call anti-enumeration: unlinked phone still gathers OTP
 * 18. In-call /api/telephony/verify/otp invalid OTP reprompts
 * 19. In-call /api/telephony/verify/otp 3 invalid OTPs terminates verification
 * 20. In-call /api/telephony/verify/otp correct OTP verifies session and attaches userId
 * 21. Verified in-call session can execute task assistant commands
 * 22. In-call caller cannot bypass verification with spoofed From header
 * 23. In-call webhook parameters cannot override verified userId
 * 24. No secret, hash, or API token leakage in responses
 */

const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const app = require('./server');
const config = require('./src/config/env');
const { getDb } = require('./src/db/database');
const { AuthService } = require('./src/services/auth.service');
const { TaskService } = require('./src/services/task.service');
const { PhoneVerificationService } = require('./src/services/phoneVerification.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const telephonySessionService = require('./src/services/telephonySession.service');

const TEST_PORT = 5011;
const TEST_AUTH_TOKEN = 'phase9_3_test_auth_token_secret_abcdef12345';
const TEST_ACCOUNT_SID = 'ACtest_phase93_0000000000000000000';
const TEST_BASE_URL = 'https://telephony.vaani.ai';

// Helpers
function makeJsonPost(path, body = {}, token = null) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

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
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
        } catch {
          resolve({ status: res.statusCode, body: null, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function makeJsonGet(path, token = null) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'GET',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
        } catch {
          resolve({ status: res.statusCode, body: null, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

function makeJsonDelete(path, token = null) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'DELETE',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
        } catch {
          resolve({ status: res.statusCode, body: null, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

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

// Test runner
async function runTests() {
  console.log('\n======================================================');
  console.log('   PHASE 9.3: SECURE PHONE VERIFICATION TEST SUITE   ');
  console.log('======================================================\n');

  // Configure test Twilio config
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
    const db = getDb();
    const testTimestamp = Date.now();
    const emailA = `test_user_p93_a_${testTimestamp}@example.com`;
    const emailB = `test_user_p93_b_${testTimestamp}@example.com`;
    const userA = AuthService.register({ name: 'User 93A', email: emailA, password: 'Password123!' });
    const userB = AuthService.register({ name: 'User 93B', email: emailB, password: 'Password123!' });
    const tokenA = userA.token;
    const tokenB = userB.token;
    const testPhoneA = '9876543210'; // Standard Indian 10-digit
    const normalizedPhoneA = '+919876543210';

    console.log('\n--- SECTION 1: AUTHENTICATED PHONE ENROLLMENT ---');

    // Test 1: POST /api/auth/phone/enroll without auth -> 401
    const unauthEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: testPhoneA });
    assert(unauthEnroll.status === 401, 'POST /api/auth/phone/enroll without auth returns 401');

    // Test 2: POST /api/auth/phone/enroll invalid phone format -> 400
    const invalidPhoneEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: 'not_a_phone' }, tokenA);
    assert(invalidPhoneEnroll.status === 400, 'POST /api/auth/phone/enroll rejects invalid phone format with 400');

    // Test 3: POST /api/auth/phone/enroll valid auth & phone -> creates challenge
    const validEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: testPhoneA }, tokenA);
    assert(validEnroll.status === 200, 'POST /api/auth/phone/enroll succeeds with 200');
    assert(validEnroll.body?.data?.phoneNumber === normalizedPhoneA, 'Phone normalized to E.164 (+919876543210)');
    const challengeIdA = validEnroll.body?.data?.challengeId;
    assert(challengeIdA && challengeIdA.startsWith('vch_'), 'Challenge ID generated');

    // Test 4: Rate-limiting / 60s cooldown -> 429
    const cooldownEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: testPhoneA }, tokenA);
    assert(cooldownEnroll.status === 429, 'Immediate second challenge request is rate-limited (429)');

    console.log('\n--- SECTION 2: OTP VERIFICATION & ATTEMPT LOCKOUT ---');

    // Test 5: POST /api/auth/phone/verify without auth -> 401
    const unauthVerify = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '123456' });
    assert(unauthVerify.status === 401, 'POST /api/auth/phone/verify without auth returns 401');

    // Test 6: POST /api/auth/phone/verify invalid OTP format -> 400
    const invalidFormatVerify = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '123' }, tokenA);
    assert(invalidFormatVerify.status === 400, 'POST /api/auth/phone/verify rejects non-6-digit OTP with 400');

    // Test 7: POST /api/auth/phone/verify wrong OTP -> 400 (decrements attempts)
    const wrongOtp1 = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '000000' }, tokenA);
    assert(wrongOtp1.status === 400 && wrongOtp1.body?.error?.code === 'INVALID_OTP', 'Wrong OTP rejected with 400 INVALID_OTP');

    // Test 8: Max attempts exceeded -> lockout
    await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '000001' }, tokenA);
    await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '000002' }, tokenA);
    const lockedVerify = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: '000003' }, tokenA);
    assert(lockedVerify.status === 429, 'Exceeding 3 incorrect attempts locks out challenge with 429');

    console.log('\n--- SECTION 3: ACCOUNT LINKING & DUPLICATE PREVENTION ---');

    // Clear rate limit by backdating recent challenge in DB for testing
    db.prepare(`UPDATE phone_verifications SET created_at = datetime('now', '-2 minutes') WHERE phone_number = ?`).run(normalizedPhoneA);

    // Issue a fresh challenge
    const freshEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: testPhoneA }, tokenA);
    assert(freshEnroll.status === 200, 'Fresh challenge issued after cooldown');

    // Retrieve mock OTP dispatched
    const mockOtp = PhoneVerificationService.mockProvider.getLastMockOtp(normalizedPhoneA);
    assert(mockOtp && mockOtp.length === 6, 'Mock OTP retrieved from MockVerifyProvider');

    // Test 9: Verify with correct OTP
    const correctVerify = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: mockOtp }, tokenA);
    assert(correctVerify.status === 200 && correctVerify.body?.data?.verified === true, 'Correct OTP marks phone verified');

    // Test 10: GET /api/auth/me returns phoneNumber and phoneVerifiedAt
    const meRes = await makeJsonGet('/api/auth/me', tokenA);
    assert(meRes.body?.data?.user?.phoneNumber === normalizedPhoneA, 'User profile reflects linked phone number');
    assert(meRes.body?.data?.user?.phoneVerifiedAt !== null, 'User profile reflects phoneVerifiedAt timestamp');

    // Test 11: Second user cannot link already-verified phone -> 409 Conflict
    const conflictEnroll = await makeJsonPost('/api/auth/phone/enroll', { phoneNumber: testPhoneA }, tokenB);
    assert(conflictEnroll.status === 409, 'Attempt to link already-linked phone returns 409 PHONE_ALREADY_LINKED');

    // Test 12: Single-use OTP: reused OTP rejected
    const reuseVerify = await makeJsonPost('/api/auth/phone/verify', { phoneNumber: testPhoneA, otp: mockOtp }, tokenA);
    assert(reuseVerify.status === 400, 'Reusing previously verified OTP is rejected');

    // Test 13: DELETE /api/auth/phone unlinks phone
    const unlinkRes = await makeJsonDelete('/api/auth/phone', tokenA);
    assert(unlinkRes.status === 200, 'DELETE /api/auth/phone unlinks phone');
    const meUnlinked = await makeJsonGet('/api/auth/me', tokenA);
    assert(meUnlinked.body?.data?.user?.phoneNumber === null, 'User profile phoneNumber is cleared');

    // Re-link User A's phone for telephony in-call verification tests
    db.prepare(`UPDATE users SET phone_number = ?, phone_verified_at = datetime('now') WHERE id = ?`).run(normalizedPhoneA, userA.user.id);

    console.log('\n--- SECTION 4: IN-CALL TELEPHONY VERIFICATION FLOW ---');

    const callSid = `CA_test_p93_${Date.now()}`;

    // Test 14: In-call /verify/start without signature -> 403
    const unauthCallStart = await makeRawPostWithoutSignature('/api/telephony/verify/start', { CallSid: callSid });
    assert(unauthCallStart.status === 403, 'POST /api/telephony/verify/start without valid signature returns 403');

    // Test 15: In-call /verify/start with valid signature -> TwiML Gather for phone DTMF
    const validCallStart = await makeTwilioPost('/api/telephony/verify/start', { CallSid: callSid });
    assert(validCallStart.status === 200, 'POST /api/telephony/verify/start returns 200');
    assert(validCallStart.raw.includes('<Gather'), 'TwiML response contains <Gather> for phone DTMF');
    assert(validCallStart.raw.includes('/api/telephony/verify/phone'), 'TwiML gather action routes to /verify/phone');

    // Test 16: In-call /verify/phone receives phone DTMF and generates OTP challenge
    // Backdate any existing challenge for testPhoneA so rate limit doesn't block
    db.prepare(`UPDATE phone_verifications SET created_at = datetime('now', '-2 minutes') WHERE phone_number = ?`).run(normalizedPhoneA);

    const callPhoneSubmit = await makeTwilioPost('/api/telephony/verify/phone', {
      CallSid: callSid,
      Digits: testPhoneA
    });
    assert(callPhoneSubmit.status === 200, 'POST /api/telephony/verify/phone returns 200');
    assert(callPhoneSubmit.raw.includes('<Gather') && callPhoneSubmit.raw.includes('numDigits="6"'), 'TwiML response gathers 6-digit OTP');
    assert(callPhoneSubmit.raw.includes('/api/telephony/verify/otp'), 'TwiML gather action routes to /verify/otp');

    const inCallOtp = PhoneVerificationService.mockProvider.getLastMockOtp(normalizedPhoneA);
    assert(inCallOtp && inCallOtp.length === 6, 'Mock OTP generated for in-call challenge');

    // Test 17: In-call anti-enumeration test
    const unlinkedSid = `CA_unlinked_${Date.now()}`;
    const unlinkedPhone = '9' + String(Date.now() % 1000000000).padStart(9, '0');
    const unlinkedRes = await makeTwilioPost('/api/telephony/verify/phone', {
      CallSid: unlinkedSid,
      Digits: unlinkedPhone
    });
    assert(unlinkedRes.status === 200 && unlinkedRes.raw.includes('numDigits="6"'), 'Anti-enumeration: unlinked phone still gathers OTP');

    // Test 18: In-call /verify/otp with wrong OTP reprompts
    const wrongCallOtp = await makeTwilioPost('/api/telephony/verify/otp', {
      CallSid: callSid,
      Digits: '999999'
    });
    assert(wrongCallOtp.status === 200 && wrongCallOtp.raw.includes('numDigits="6"'), 'Incorrect OTP reprompts for OTP digits');

    // Test 19: In-call /verify/otp 3 failures clears verification
    await makeTwilioPost('/api/telephony/verify/otp', { CallSid: callSid, Digits: '999998' });
    const thirdFailOtp = await makeTwilioPost('/api/telephony/verify/otp', { CallSid: callSid, Digits: '999997' });
    assert(thirdFailOtp.status === 200 && !thirdFailOtp.raw.includes('numDigits="6"'), '3 invalid attempts terminates OTP gather');

    // Reset challenge for successful verification test
    db.prepare(`UPDATE phone_verifications SET created_at = datetime('now', '-2 minutes') WHERE phone_number = ?`).run(normalizedPhoneA);
    await makeTwilioPost('/api/telephony/verify/phone', { CallSid: callSid, Digits: testPhoneA });
    const freshInCallOtp = PhoneVerificationService.mockProvider.getLastMockOtp(normalizedPhoneA);

    // Test 20: In-call /verify/otp correct OTP marks session verified
    const correctCallOtp = await makeTwilioPost('/api/telephony/verify/otp', {
      CallSid: callSid,
      Digits: freshInCallOtp
    });
    assert(correctCallOtp.status === 200, 'POST /api/telephony/verify/otp returns 200');
    assert(correctCallOtp.raw.includes('verified successfully') || correctCallOtp.raw.includes('Welcome'), 'Voice response confirms verification success');

    const verifiedSession = telephonySessionService.getSession(callSid);
    assert(verifiedSession?.isVerified === true, 'Session state isVerified is TRUE');
    assert(verifiedSession?.verifiedUserId === userA.user.id, 'Session state verifiedUserId matches User A ID');

    console.log('\n--- SECTION 5: ACCESS CONTROL & SPOOFING PREVENTION ---');

    // Mock AI Task Assistant to prevent consuming live Gemini quota
    const origParse = AiTaskAssistantService.parseUserIntentWithGemini;
    const origProcess = AiTaskAssistantService.processTaskCommand;
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'LIST_TASKS',
      spokenMessage: 'Here are your tasks.'
    });
    AiTaskAssistantService.processTaskCommand = async ({ userId }) => ({
      success: true,
      intent: 'LIST_TASKS',
      spokenMessage: `User ${userId} has 1 active task.`
    });

    // Seed a task for User A
    const userATask = TaskService.createTask({
      userId: userA.user.id,
      title: 'Secret User A Task',
      priority: 'high'
    });

    // Test 21: Verified in-call session can process task commands
    const listTasksRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: callSid,
      SpeechResult: 'What are my tasks?'
    });
    assert(listTasksRes.status === 200, 'Verified session can query tasks via /process-speech');
    assert(listTasksRes.raw.includes(`User ${userA.user.id}`), 'Task command processed for verified user');

    // Test 22: Caller ID spoofing does not grant task access
    const spoofedCallSid = `CA_spoofed_${Date.now()}`;
    const spoofedIncoming = await makeTwilioPost('/api/telephony/incoming', {
      CallSid: spoofedCallSid,
      From: normalizedPhoneA // Spoofing Caller ID!
    });
    assert(spoofedIncoming.status === 200, 'Spoofed call connects');
    const spoofedSession = telephonySessionService.getSession(spoofedCallSid);
    assert(spoofedSession?.isVerified === false, 'Caller ID alone NEVER sets isVerified to true');
    assert(spoofedSession?.verifiedUserId === null, 'verifiedUserId remains NULL despite spoofed From header');

    // Test 23: Webhook payload parameters cannot override verifiedUserId
    const overrideRes = await makeTwilioPost('/api/telephony/process-speech', {
      CallSid: spoofedCallSid,
      SpeechResult: 'Show my tasks',
      userId: userA.user.id // Attempting injection!
    });
    assert(
      overrideRes.raw.includes('security') ||
      overrideRes.raw.includes('unverified') ||
      overrideRes.raw.includes('not permitted'),
      'Unverified session blocked from tasks regardless of injected userId param'
    );
    assert(!overrideRes.raw.includes(`User ${userA.user.id}`), 'Injected userId was ignored');

    // Restore mocked AI methods
    AiTaskAssistantService.parseUserIntentWithGemini = origParse;
    AiTaskAssistantService.processTaskCommand = origProcess;

    // Test 24: No secret or hash leakage in any response
    const dbHash = db.prepare('SELECT otp_hash FROM phone_verifications WHERE phone_number = ? LIMIT 1').get(normalizedPhoneA);
    const saltPart = dbHash?.otp_hash?.split(':')[0];
    const hashPart = dbHash?.otp_hash?.split(':')[1];

    assert(
      !correctVerify.raw.includes(hashPart) &&
      !correctCallOtp.raw.includes(hashPart) &&
      !validEnroll.raw.includes(hashPart),
      'No OTP hashes leaked in responses'
    );
    assert(
      !correctVerify.raw.includes(TEST_AUTH_TOKEN) &&
      !correctCallOtp.raw.includes(TEST_AUTH_TOKEN),
      'No Twilio auth secrets leaked in responses'
    );

    // Clean up test tasks and users
    try {
      db.prepare('DELETE FROM tasks WHERE id = ?').run(userATask.id);
      db.prepare('DELETE FROM phone_verifications WHERE phone_number = ?').run(normalizedPhoneA);
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(userA.user.id, userB.user.id);
    } catch { /* ignore */ }

  } catch (err) {
    console.error('Unhandled test suite error:', err);
    failed++;
  } finally {
    server.close();
    console.log(`\n======================================================`);
    console.log(`Phase 9.3 Tests Finished: ${passed} PASSED, ${failed} FAILED`);
    console.log(`======================================================\n`);

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }
}

runTests();
